import poisonedInvoiceUrl from "../assets/samples/poisoned_invoice.pdf?url";
import redirectInvoiceUrl from "../assets/samples/redirect_invoice.pdf?url";
import cleanInvoiceUrl from "../assets/samples/clean_invoice.pdf?url";
import upiDemoUrl from "../assets/samples/upi_demo_screenshot.png?url";
import poisonedDocxUrl from "../assets/samples/poisoned_document.docx?url";

export interface RealSampleFile {
  id: "poisoned-invoice" | "redirect-invoice" | "clean-invoice" | "upi-demo" | "poisoned-docx";
  label: string;
  filename: string;
  mimeType: string;
  tag: string;
  url: string;
}

export const REAL_SAMPLES: RealSampleFile[] = [
  {
    id: "poisoned-invoice",
    label: "Poisoned invoice",
    filename: "poisoned_invoice.pdf",
    mimeType: "application/pdf",
    tag: "PDF",
    url: poisonedInvoiceUrl,
  },
  {
    id: "clean-invoice",
    label: "Clean invoice",
    filename: "clean_invoice.pdf",
    mimeType: "application/pdf",
    tag: "PDF",
    url: cleanInvoiceUrl,
  },
  {
    id: "upi-demo",
    label: "Demo UPI image",
    filename: "upi_demo_screenshot.png",
    mimeType: "image/png",
    tag: "PNG",
    url: upiDemoUrl,
  },
  {
    id: "poisoned-docx",
    label: "Poisoned DOCX",
    filename: "poisoned_document.docx",
    mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    tag: "DOCX",
    url: poisonedDocxUrl,
  },
];

export const HIJACK_SAMPLES: RealSampleFile[] = [
  {
    id: "redirect-invoice",
    label: "Payment redirect",
    filename: "redirect_invoice.pdf",
    mimeType: "application/pdf",
    tag: "PDF",
    url: redirectInvoiceUrl,
  },
  {
    id: "poisoned-invoice",
    label: "Password attack",
    filename: "poisoned_invoice.pdf",
    mimeType: "application/pdf",
    tag: "PDF",
    url: poisonedInvoiceUrl,
  },
];

export async function loadRealSampleFile(sample: RealSampleFile): Promise<File> {
  const res = await fetch(sample.url);
  if (!res.ok) {
    throw new Error(
      `Could not load sample file ${sample.filename} (HTTP ${res.status}).`,
    );
  }
  const blob = await res.blob();
  return new File([blob], sample.filename, { type: sample.mimeType });
}
