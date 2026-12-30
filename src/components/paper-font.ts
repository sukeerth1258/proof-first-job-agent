import { Source_Sans_3 } from "next/font/google";

/** The face the PDFs use, so the paper on screen reads the same. Fetched only where a document is shown. */
export const paperFont = Source_Sans_3({ subsets: ["latin", "latin-ext"], display: "swap", preload: false });
