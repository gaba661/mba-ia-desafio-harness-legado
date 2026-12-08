// Raiz de composição: monta repositórios e serviços uma vez. Só main.ts usa.
import { suggestReply } from './integrations/ai-client'
import { attachmentRepository } from './repositories/attachment-repository'
import { healthRepository } from './repositories/health-repository'
import { replyRepository } from './repositories/reply-repository'
import { statsRepository } from './repositories/stats-repository'
import { ticketRepository } from './repositories/ticket-repository'
import { userRepository } from './repositories/user-repository'
import { AttachmentService } from './services/attachment-service'
import { AuthService } from './services/auth-service'
import { HealthService } from './services/health-service'
import { StatsService } from './services/stats-service'
import { SuggestionService } from './services/suggestion-service'
import { TicketService } from './services/ticket-service'

export function createServices(uploadDir: string) {
  const ticketService = new TicketService(ticketRepository, replyRepository)
  return {
    authService: new AuthService(userRepository),
    ticketService,
    attachmentService: new AttachmentService(attachmentRepository, ticketService, uploadDir),
    suggestionService: new SuggestionService(ticketService, userRepository, suggestReply),
    statsService: new StatsService(statsRepository),
    healthService: new HealthService(healthRepository),
  }
}
