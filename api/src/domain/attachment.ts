// Arquivo recebido num upload, já sem nada do Express/multer.
export interface UploadedFile {
  originalName: string
  mimeType: string
  size: number
  buffer: Buffer
}
