/// <reference lib="webworker" />
/**
 * pdf.worker: hosts pdf.js's parser in a Web Worker so text extraction never
 * blocks the page. Only the extracted text ever leaves the browser.
 */
import "pdfjs-dist/build/pdf.worker.mjs";
