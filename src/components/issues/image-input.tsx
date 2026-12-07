"use client";

import { useRef } from "react";
import { ImagePlus } from "lucide-react";
import { Button } from "@/components/ui/button";

const isImage = (file: File) =>
  file.type.startsWith("image/") || /\.(heic|heif|tiff?|bmp|avif)$/i.test(file.name);

/** Imagens vindas de um colar (Ctrl/Cmd+V) ou de um arrastar. */
export const imagesFrom = (data: DataTransfer | null) =>
  Array.from(data?.files ?? []).filter(isImage);

export function ImageButton({
  onFiles,
  disabled,
  label = "Adicionar imagem",
}: {
  onFiles: (files: File[]) => void;
  disabled?: boolean;
  label?: string;
}) {
  const input = useRef<HTMLInputElement>(null);

  return (
    <>
      <input
        ref={input}
        type="file"
        accept="image/*,.heic,.heif"
        multiple
        hidden
        aria-label={label}
        onChange={(event) => {
          const files = Array.from(event.target.files ?? []);
          event.target.value = "";
          if (files.length) onFiles(files);
        }}
      />
      <Button
        type="button"
        variant="outline"
        className="border-brand/50 bg-transparent text-gray-100 hover:bg-brand/20 hover:text-gray-100"
        disabled={disabled} onClick={() => input.current?.click()}>
        <ImagePlus className="mr-2 h-4 w-4" />
        {label}
      </Button>
    </>
  );
}
