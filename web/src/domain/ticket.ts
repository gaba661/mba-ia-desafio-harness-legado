// Tipos de domínio do front. Cópia deliberada dos de api/src/domain/ticket.ts:
// o front não importa nada de api/ (G8). Se a API mudar um desses valores, mude aqui também.
export type TicketStatus = 'open' | 'in_progress' | 'resolved'

export type TicketCategory = 'billing' | 'technical' | 'account' | 'other'

export type TicketPriority = 'low' | 'medium' | 'high' | 'urgent'

export type TriageStatus = 'pending' | 'done' | 'failed'
