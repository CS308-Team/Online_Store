import { isMissingEndpoint } from "./apiErrors";

export const invoiceFileName = (orderId) => `invoice_${orderId}.pdf`;

// SHOP-174: What to tell the product manager when the PDF cannot be opened.
export function invoicePdfErrorMessage(err) {
  if (err?.status === 0) return err.message;
  if (isMissingEndpoint(err)) return "Invoice PDFs are not available yet. Please try again later.";
  if (err?.status === 404) return "This invoice could not be found.";
  if (err?.status === 401 || err?.status === 403) return "You are not allowed to see this invoice. Please log in again.";
  return "Couldn't get the PDF. Please try again.";
}

// Opens the PDF in a new tab. The tab is opened right away (inside the click),
// so pop-up blockers allow it, and gets the PDF once it has arrived.
export async function openPdfInNewTab(loadPdf) {
  const tab = window.open("", "_blank");
  try {
    const url = URL.createObjectURL(await loadPdf());
    if (tab) tab.location.href = url;
    else window.location.assign(url);
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  } catch (err) {
    tab?.close();
    throw err;
  }
}

// Saves the PDF under the given file name.
export async function downloadPdf(loadPdf, fileName) {
  const url = URL.createObjectURL(await loadPdf());
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
