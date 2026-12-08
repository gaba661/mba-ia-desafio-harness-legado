import { describe, expect, it } from 'vitest'
import { AttachmentService } from './attachment-service'
import { TicketService } from './ticket-service'
import { DomainError } from '../domain/errors'
import { CurrentUser, Ticket } from '../domain/ticket'
import { AttachmentRepository } from '../repositories/attachment-repository'

function fakeTicketService(ticket: Pick<Ticket, 'id' | 'customerId'>) {
  return {
    getById: async (user: CurrentUser, id: string) => {
      if (id !== ticket.id || (user.role === 'customer' && user.id !== ticket.customerId)) {
        throw new DomainError('not_found', 'Chamado não encontrado')
      }
      return ticket
    },
  } as unknown as TicketService
}

const fakeAttachments = {
  create: async (data) => ({ id: 'att1', createdAt: new Date(), ...data }),
  findById: async () => null,
} satisfies AttachmentRepository

const ticket = { id: 't1', customerId: 'c1' }
const cliente: CurrentUser = { id: 'c1', role: 'customer' }

describe('AttachmentService', () => {
  const service = new AttachmentService(fakeAttachments, fakeTicketService(ticket), 'uploads-de-teste')

  it('exige arquivo', async () => {
    await expect(service.upload(cliente, 't1')).rejects.toMatchObject({ code: 'validation_error' })
  })

  it('recusa arquivo maior que 5 MB', async () => {
    const file = { size: 5 * 1024 * 1024 + 1, mimeType: 'text/plain', originalName: 'a.txt', buffer: Buffer.from('') }
    await expect(service.upload(cliente, 't1', file)).rejects.toMatchObject({ code: 'file_too_large' })
  })

  it('recusa tipo não suportado', async () => {
    const file = { size: 10, mimeType: 'image/gif', originalName: 'a.gif', buffer: Buffer.from('') }
    await expect(service.upload(cliente, 't1', file)).rejects.toMatchObject({ code: 'unsupported_type' })
  })

  it('não deixa outro cliente enviar', async () => {
    await expect(service.upload({ id: 'c2', role: 'customer' }, 't1')).rejects.toMatchObject({ code: 'not_found' })
  })
})
