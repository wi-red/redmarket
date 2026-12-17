import localFont from "next/font/local";

export const display = localFont({
  src: "../fonts/Archivo-latin.woff2",
  weight: "400 800",
  style: "normal",
  display: "swap",
  variable: "--font-display",
  declarations: [{ prop: "font-stretch", value: "75% 100%" }],
});

export const body = localFont({
  src: "../fonts/AtkinsonHyperlegibleNext-latin.woff2",
  weight: "400 700",
  style: "normal",
  display: "swap",
  variable: "--font-body",
});
