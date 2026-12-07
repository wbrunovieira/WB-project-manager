declare module "bmp-js" {
  const bmp: { decode(input: Buffer): { data: Buffer; width: number; height: number } };
  export default bmp;
}

declare module "heic-convert" {
  export default function convert(options: {
    buffer: Buffer;
    format: "JPEG" | "PNG";
    quality?: number;
  }): Promise<ArrayBuffer>;
}
