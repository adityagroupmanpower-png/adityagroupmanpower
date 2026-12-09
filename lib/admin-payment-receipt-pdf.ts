import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { PDFDocument, StandardFonts, rgb, type PDFFont } from "pdf-lib";

export type AdminPaymentReceipt = {
  receiptNumber: string;
  dateStr: string;
  candidateName: string;
  email: string;
  phone: string | null;
  mode: "Cash" | "Online";
  amountInPaise: number;
};

export async function createAdminPaymentReceiptPdf(receipt: AdminPaymentReceipt) {
  const pdf = await PDFDocument.create();
  pdf.setTitle(`Payment Receipt - ${receipt.receiptNumber}`);
  pdf.setAuthor("Aditya Group Manpower");
  const page = pdf.addPage([595, 842]);
  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const supportedCharacters = new Set(regular.getCharacterSet());
  const logo = await pdf.embedPng(
    await readFile(join(process.cwd(), "public", "aditya-group-official.png")),
  );
  const ink = rgb(0.08, 0.14, 0.23);
  const muted = rgb(0.33, 0.39, 0.47);
  const green = rgb(0.06, 0.42, 0.28);
  const line = rgb(0.87, 0.90, 0.93);
  const light = rgb(0.95, 0.97, 0.99);
  const margin = 42;
  const contentWidth = 511;

  function drawText(
    text: string, x: number, y: number, size: number,
    font: PDFFont = regular, color = ink, maxWidth = contentWidth,
  ) {
    const value = Array.from(text.replace(/\s+/g, " "), (character) =>
      supportedCharacters.has(character.codePointAt(0)!) ? character : "?",
    ).join("");
    const width = font.widthOfTextAtSize(value, size);
    const fittedSize = Math.max(8, Math.min(size, size * maxWidth / (width || 1)));
    let fittedText = value;
    if (font.widthOfTextAtSize(value, fittedSize) > maxWidth) {
      while (font.widthOfTextAtSize(fittedText + "...", fittedSize) > maxWidth) {
        fittedText = fittedText.slice(0, -1);
      }
      fittedText += "...";
    }
    page.drawText(fittedText, { x, y, size: fittedSize, font, color });
  }

  function rule(y: number) {
    page.drawLine({ start: { x: margin, y }, end: { x: 553, y }, thickness: 1, color: line });
  }

  page.drawRectangle({ x: 0, y: 834, width: 595, height: 8, color: ink });
  const logoScale = Math.min(112 / logo.width, 65 / logo.height);
  const logoSize = logo.scale(logoScale);
  page.drawImage(logo, { x: margin, y: 748 + (65 - logoSize.height) / 2, ...logoSize });
  page.drawLine({ start: { x: 163, y: 752 }, end: { x: 163, y: 808 }, thickness: 1, color: line });
  drawText("ADITYA GROUP", 181, 792, 19, bold);
  drawText("MANPOWER & PLACEMENT SERVICES", 181, 773, 10, bold, muted);
  drawText("Bahadarabad, Uttarakhand", 181, 756, 9, regular, muted);
  rule(731);

  drawText("Payment Receipt", margin, 679, 31, bold);
  drawText("Premium Candidate Service", margin, 654, 12, regular, muted);
  page.drawRectangle({ x: 480, y: 674, width: 73, height: 26, color: rgb(0.89, 0.97, 0.93) });
  drawText("PAID", 503, 683, 10, bold, green);

  page.drawRectangle({ x: margin, y: 548, width: contentWidth, height: 82, color: light });
  drawText("TOTAL AMOUNT PAID", 60, 601, 9, bold, muted);
  const amount = (receipt.amountInPaise / 100).toLocaleString("en-IN", {
    minimumFractionDigits: 2, maximumFractionDigits: 2,
  });
  drawText(`INR ${amount}`, 60, 566, 26, bold, ink, 300);
  drawText("PAYMENT MODE", 400, 601, 9, bold, muted);
  drawText(receipt.mode, 400, 572, 17, bold);

  function section(title: string, top: number, rows: [string, string][]) {
    drawText(title, margin, top, 10, bold, muted);
    rule(top - 12);
    rows.forEach(([label, value], index) => {
      const y = top - 36 - index * 33;
      drawText(label, margin, y, 10, bold);
      drawText(value, 190, y, 11, regular, ink, 363);
      rule(y - 12);
    });
  }

  section("PAYMENT DETAILS", 508, [
    ["Receipt number", receipt.receiptNumber],
    ["Payment date (IST)", receipt.dateStr],
    ["Payment status", "Paid"],
  ]);
  section("CANDIDATE DETAILS", 358, [
    ["Full name", receipt.candidateName],
    ["Registered email", receipt.email],
    ["Phone", receipt.phone || "-"],
  ]);

  drawText("Thank you for choosing Aditya Group Manpower.", margin, 173, 12, bold);
  drawText("Please keep this receipt for your records.", margin, 153, 10, regular, muted);
  rule(119);
  drawText("Shop No. 9, Hari Market, Denso Chowk, Bahadarabad, Uttarakhand 249402", margin, 98, 9, regular, muted);
  drawText("info@adityagroupmanpower.co.in", margin, 81, 9, regular, muted);
  drawText("Computer-generated receipt. No signature required.", margin, 54, 8, regular, muted);

  return Buffer.from(await pdf.save());
}
