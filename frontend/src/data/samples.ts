import poisonedInvoiceUrl from "../assets/samples/poisoned_invoice.pdf?url";
import cleanInvoiceUrl from "../assets/samples/clean_invoice.pdf?url";
import upiDemoUrl from "../assets/samples/upi_demo_screenshot.png?url";

export interface RealSampleFile {
  id: "poisoned-invoice" | "clean-invoice" | "upi-demo";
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
