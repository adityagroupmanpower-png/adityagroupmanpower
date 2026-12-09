import { Prisma } from "@prisma/client";
import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { Resend } from "resend";
import { z } from "zod";
import { createAdminPaymentReceiptPdf, type AdminPaymentReceipt } from "@/lib/admin-payment-receipt-pdf";
import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/lib/require-admin";

const paymentInput = z.object({
  amount: z.number().positive(),
  mode: z.enum(["CASH", "ONLINE"]).optional(),
});

async function emailReceipt(receipt: AdminPaymentReceipt) {
  try {
    const resend = new Resend(process.env.RESEND_API_KEY);
    const pdf = await createAdminPaymentReceiptPdf(receipt);
    const { error } = await resend.emails.send({
      from: "Aditya Group Manpower <info@adityagroupmanpower.co.in>",
      to: receipt.email,
      replyTo: "adityagroupmanpower@gmail.com",
      subject: `Payment Receipt ${receipt.receiptNumber} - Aditya Group Manpower`,
      text: [
        `Dear ${receipt.candidateName},`,
        "",
        "Your Premium Candidate payment has been recorded. Your official PDF receipt is attached.",
        "",
        `Receipt: ${receipt.receiptNumber}`,
        `Amount paid: INR ${(receipt.amountInPaise / 100).toFixed(2)}`,
        `Payment mode: ${receipt.mode}`,
        `Payment date (IST): ${receipt.dateStr}`,
        "",
        "Aditya Group Manpower",
      ].join("\n"),
      attachments: [{ filename: `${receipt.receiptNumber}.pdf`, content: pdf }],
    });
    if (error) throw new Error(error.name);
    return true;
  } catch (error) {
    console.error("Payment receipt email failed", receipt.receiptNumber, error instanceof Error ? error.name + ": " + error.message : "Unknown error");
    return false;
  }
}

export async function markCandidatePaid(
  request: Request,
  params: Promise<{ id: string }>,
  fixedMode?: "CASH" | "ONLINE",
) {
  try {
    await requireAdmin();
    const { id } = await params;
    const input = paymentInput.safeParse(await request.json().catch(() => null));
    const amountInPaise = input.success ? Math.round(input.data.amount * 100) : 0;
    if (!input.success || amountInPaise < 1 || amountInPaise > 2147483647 ||
        Math.abs(input.data.amount * 100 - amountInPaise) > 0.000001) {
      return NextResponse.json({ success: false, message: "Enter a valid amount with up to two decimal places." }, { status: 400 });
    }
    const mode = fixedMode ?? input.data.mode;
    if (!mode) {
      return NextResponse.json({ success: false, message: "Select Cash or Online as the payment mode." }, { status: 400 });
    }

    const result = await prisma.$transaction(async (tx) => {
      const candidate = await tx.candidateProfile.findFirst({
        where: { OR: [{ id }, { userId: id }] },
        select: { phone: true, userId: true, user: { select: { fullName: true, email: true } } },
      });
      if (!candidate) return { status: "not-found" } as const;

      const existingPayment = await tx.payment.findFirst({
        where: { userId: candidate.userId, status: "SUCCESS" },
        select: { id: true },
      });
      if (existingPayment) return { status: "already-paid" } as const;

      const receiptNumber = `AGM-${mode}-${Date.now()}-${randomUUID().slice(0, 8).toUpperCase()}`;
      const payment = await tx.payment.create({
        data: { userId: candidate.userId, mode, amount: amountInPaise, currency: "INR", status: "SUCCESS", receiptNumber },
      });
      return { status: "created", payment, candidate, receiptNumber } as const;
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });

    if (result.status === "not-found") {
      return NextResponse.json({ success: false, message: "Candidate not found." }, { status: 404 });
    }
    if (result.status === "already-paid") {
      return NextResponse.json({ success: false, message: "User is already paid." }, { status: 409 });
    }

    const receiptDetails = {
      receiptNumber: result.receiptNumber,
      dateStr: result.payment.createdAt.toLocaleString("en-IN", {
        timeZone: "Asia/Kolkata", dateStyle: "long", timeStyle: "short",
      }),
      candidateName: result.candidate.user.fullName,
      phone: result.candidate.phone,
      amount: result.payment.amount / 100,
    };
    const receiptEmailSent = await emailReceipt({
      ...receiptDetails,
      amountInPaise: result.payment.amount,
      email: result.candidate.user.email,
      mode: mode === "CASH" ? "Cash" : "Online",
    });

    return NextResponse.json({
      success: true,
      message: "User successfully upgraded to paid.",
      payment: result.payment,
      receiptDetails,
      receiptEmailSent,
    });
  } catch (error) {
    if (error instanceof Error && error.message === "Unauthorized") {
      return NextResponse.json({ success: false, message: "Unauthorized" }, { status: 401 });
    }
    if (error instanceof Error && error.message === "Forbidden") {
      return NextResponse.json({ success: false, message: "Forbidden" }, { status: 403 });
    }
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2034") {
      return NextResponse.json({ success: false, message: "A concurrent payment update occurred. Refresh the candidate list and check the payment status." }, { status: 409 });
    }
    console.error("Mark paid failed", error);
    return NextResponse.json({ success: false, message: "Internal server error." }, { status: 500 });
  }
}
