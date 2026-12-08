import { Router } from 'express'
import { asyncHandler } from '../errors'
import { currentUser, requireAuth } from '../middlewares/auth'
import { uploadsConfig } from '../../config/uploads'
import { AttachmentService } from '../../services/attachment-service'

export default function attachmentRoutes(attachmentService: AttachmentService) {
  const router = Router()

  router.get(
    '/:id/download',
    requireAuth,
    asyncHandler(async (req, res) => {
      const { attachment, storedName } = await attachmentService.getForDownload(currentUser(res), req.params.id)
      const asciiName = attachment.originalName.replace(/[^\x20-\x7e]/g, '_').replace(/"/g, '')
      res.setHeader('Content-Type', attachment.mimeType)
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="${asciiName}"; filename*=UTF-8''${encodeURIComponent(attachment.originalName)}`,
      )
      // root: só o nome do arquivo é examinado, então a pasta de anexos pode ficar em .balcao/.
      res.sendFile(storedName, { root: uploadsConfig.dir })
    }),
  )

  return router
}
