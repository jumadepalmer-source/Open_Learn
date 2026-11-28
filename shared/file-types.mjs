const TYPES = {
  pdf: {
    icon: "pdf",
    label: "PDF document",
    extensions: ["pdf"],
    mime: ["application/pdf"],
  },
  docx: {
    icon: "docx",
    label: "Microsoft Word",
    extensions: ["docx"],
    mime: [
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    ],
  },
  pptx: {
    icon: "pptx",
    label: "Microsoft PowerPoint",
    extensions: ["pptx"],
    mime: [
      "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    ],
  },
  xlsx: {
    icon: "xlsx",
    label: "Microsoft Excel",
    extensions: ["xlsx"],
    mime: ["application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"],
  },
  csv: {
    icon: "csv",
    label: "CSV spreadsheet",
    extensions: ["csv"],
    mime: ["text/csv", "application/csv"],
  },
  video: {
    icon: "video",
    label: "Video",
    extensions: ["mp4", "webm"],
    mime: ["video/mp4", "video/webm"],
  },
  photo: {
    icon: "photo",
    label: "Image",
    extensions: ["png", "jpg", "jpeg", "webp"],
    mime: ["image/png", "image/jpeg", "image/webp"],
  },
  code: {
    icon: "code",
    label: "Markdown",
    extensions: ["md"],
    mime: ["text/markdown"],
  },
  txt: {
    icon: "txt",
    label: "Text document",
    extensions: ["txt", "vtt", "srt"],
    mime: ["text/plain", "text/vtt", "application/x-subrip"],
  },
};
export function fileTypeInfo(value = {}) {
  const name = value.fileName || value.name || "",
    extension = /\.([a-z0-9]+)$/i.exec(name)?.[1].toLowerCase() || "";
  const mime = (value.mimeType || "").split(";")[0].toLowerCase();
  const extensionType = Object.values(TYPES).find((type) =>
      type.extensions.includes(extension),
    ),
    mimeType = Object.values(TYPES).find((type) => type.mime.includes(mime));
  const selected =
    mime === "text/plain" && ["md", "txt", "vtt", "srt"].includes(extension)
      ? extensionType
      : mimeType || extensionType;
  if (!name && !mime)
    return {
      icon: null,
      extension: null,
      label: value.externalUrl ? "Learning link" : "Reading",
      fileName: null,
    };
  const actualExtension =
    selected && (selected === extensionType || !mimeType)
      ? extension
      : selected?.extensions?.[0] || extension || "file";
  return {
    icon: selected?.icon || "genericfile",
    extension: actualExtension.toUpperCase(),
    label: ["vtt", "srt"].includes(actualExtension)
      ? "Video captions"
      : selected?.label || "File",
    fileName: name || `${selected?.label || "Document"}.${actualExtension}`,
  };
}
