import type { Invoice } from "./types";

const teal = [28, 126, 116] as const;
const navy = [20, 59, 76] as const;

const money = (amount: number) =>
  new Intl.NumberFormat("en-IN", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  }).format(amount);

async function createInvoicePdf(invoice: Invoice) {
  const { default: jsPDF } = await import("jspdf");
  const pdf = new jsPDF({ format: "a4", unit: "mm" });
  const pageWidth = pdf.internal.pageSize.getWidth();
  const left = 15;
  const right = pageWidth - 15;
  const createdAt = invoice.createdAt.toDate();
  const date = createdAt.toLocaleDateString("en-GB");
  const time = createdAt.toLocaleTimeString("en-IN", {
    hour: "2-digit",
    minute: "2-digit",
  });

  pdf.setTextColor(...navy);
  pdf.setFont("times", "bold");
  pdf.setFontSize(19);
  pdf.text("MSA HOME SOLUTIONS", left, 19);
  pdf.setFontSize(24);
  pdf.setTextColor(...teal);
  pdf.text("INVOICE", right, 19, { align: "right" });

  pdf.setFont("times", "normal");
  pdf.setFontSize(10);
  pdf.setTextColor(35, 43, 48);
  pdf.text(
    [
      "GST- 10FNLPD2254J1Z9",
      "KHATA-1624, KHESRA- 2882",
      "PARASNATH KUSUM COMPLEX,",
      "NEAR LIC OFFICE",
      "BRAHMPUR, BIHAR- 802112",
    ],
    left,
    27,
    { lineHeightFactor: 1.35 },
  );

  pdf.setFont("times", "bold");
  pdf.setTextColor(...navy);
  pdf.text(`INVOICE: ${invoice.invoiceNumber}`, right, 34, { align: "right" });
  pdf.text(`DATE: ${date}  ${time}`, right, 41, { align: "right" });

  pdf.setFontSize(11);
  pdf.text("TO:", left, 62);
  pdf.setFont("times", "normal");
  pdf.setTextColor(35, 43, 48);
  pdf.text(invoice.customerName.toUpperCase(), left, 69);
  if (invoice.customerPhone) pdf.text(invoice.customerPhone, left, 75);

  const tableTop = 94;
  const descriptionX = left;
  const quantityX = 113;
  const rateX = 148;
  const amountX = right;
  pdf.setFont("times", "bold");
  pdf.setTextColor(...navy);
  pdf.text("DESCRIPTION", descriptionX, tableTop);
  pdf.text("QTY", quantityX, tableTop, { align: "center" });
  pdf.text("RATE (INC GST)", rateX, tableTop, { align: "center" });
  pdf.text("AMOUNT", amountX, tableTop, { align: "right" });

  pdf.setDrawColor(...teal);
  pdf.setLineWidth(0.35);
  let y = tableTop + 3;
  pdf.line(left, y, right, y);
  pdf.setFont("times", "normal");
  pdf.setTextColor(35, 43, 48);

  const visibleRows = Math.max(invoice.items.length, 8);
  for (let index = 0; index < visibleRows; index += 1) {
    const item = invoice.items[index];
    y += 8.5;
    if (item) {
      const description = pdf.splitTextToSize(item.description, 85);
      pdf.text(description, descriptionX, y - (description.length > 1 ? 2 : 0));
      pdf.text(String(item.quantity), quantityX, y, { align: "center" });
      pdf.text(money(item.rate), rateX, y, { align: "center" });
      pdf.text(money(item.quantity * item.rate), amountX, y, {
        align: "right",
      });
    }
    pdf.line(left, y + 3, right, y + 3);
  }

  y += 12;
  pdf.setFont("times", "bold");
  pdf.text("TOTAL", 148, y, { align: "center" });
  pdf.text(money(invoice.total), amountX, y, { align: "right" });
  pdf.line(left, y + 3, right, y + 3);
  y += 8;
  pdf.text("PAID", 148, y, { align: "center" });
  pdf.text(money(invoice.paid), amountX, y, { align: "right" });
  pdf.line(left, y + 3, right, y + 3);
  y += 8;
  pdf.text("DUE", 148, y, { align: "center" });
  pdf.text(money(invoice.due), amountX, y, { align: "right" });
  pdf.line(left, y + 3, right, y + 3);

  y += 20;
  pdf.setFont("times", "normal");
  pdf.setTextColor(35, 43, 48);
  pdf.text("Payment Terms and Jurisdiction", left, y);
  pdf.text(
    "All payment shall be made in favour of MSA Home Solutions within 7 days from the date of the invoice/bill.",
    left,
    y + 7,
    { maxWidth: right - left },
  );
  pdf.setFont("helvetica", "normal");
  pdf.setTextColor(0, 164, 207);
  pdf.text(
    [
      "MSA HOME SOLUTIONS",
      "Account Number- 45575609105",
      "State Bank of India - SBIN0002923",
    ],
    left,
    y + 20,
    { lineHeightFactor: 1.35 },
  );
  pdf.setFont("times", "bold");
  pdf.setTextColor(...navy);
  pdf.text("SUBJECT TO BUXAR JURISDICTION, BIHAR", left, y + 39);
  pdf.setFontSize(12);
  pdf.text("THANK YOU FOR YOUR BUSINESS!", left, y + 55);

  return pdf;
}

function getInvoicePdfName(invoice: Invoice) {
  return `MSA-Invoice-${invoice.invoiceNumber}.pdf`;
}

export async function downloadInvoicePdf(invoice: Invoice) {
  const pdf = await createInvoicePdf(invoice);
  pdf.save(getInvoicePdfName(invoice));
}

export async function shareInvoicePdf(invoice: Invoice) {
  const pdf = await createInvoicePdf(invoice);
  const file = new File([pdf.output("blob")], getInvoicePdfName(invoice), {
    type: "application/pdf",
  });

  if (
    typeof navigator.share !== "function"
    || typeof navigator.canShare !== "function"
    || !navigator.canShare({ files: [file] })
  ) {
    return false;
  }

  await navigator.share({
    files: [file],
    title: `MSA Home Solutions invoice ${invoice.invoiceNumber}`,
    text: `Invoice #${invoice.invoiceNumber} for ${invoice.customerName}. Total: ₹${invoice.total}; paid: ₹${invoice.paid}; due: ₹${invoice.due}.`,
  });
  return true;
}
