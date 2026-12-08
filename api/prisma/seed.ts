import { PrismaClient } from '@prisma/client'
import bcrypt from 'bcryptjs'

// Roda a cada ./scripts/subir.sh: tudo é upsert, nada duplica nem quebra na segunda vez.
// As contas voltam a ter nome, papel e senha da seed; os chamados de exemplo têm id fixo
// e as respostas deles só são criadas junto com o chamado.
const prisma = new PrismaClient()

const TICKET_BOLETO = '5e3d0c1a-0000-4000-8000-000000000001'
const TICKET_PERFIL = '5e3d0c1a-0000-4000-8000-000000000002'
const TICKET_SENHA = '5e3d0c1a-0000-4000-8000-000000000003'

async function conta(name: string, email: string, password: string, role: 'admin' | 'agent' | 'customer') {
  const passwordHash = await bcrypt.hash(password, 10)
  return prisma.user.upsert({
    where: { email },
    update: { name, role, passwordHash },
    create: { name, email, role, passwordHash },
  })
}

async function main() {
  const admin = await conta('Admin', 'admin@balcao.dev', 'Admin@123', 'admin')
  const agent = await conta('Ana Atendente', 'agente@balcao.dev', 'Agente@123', 'agent')
  const customer = await conta('Carlos Cliente', 'cliente@balcao.dev', 'Cliente@123', 'customer')

  await prisma.ticket.upsert({
    where: { id: TICKET_BOLETO },
    update: {},
    create: {
      id: TICKET_BOLETO,
      title: 'Não consigo emitir a segunda via do boleto',
      description: 'Quando clico em segunda via aparece uma tela em branco. Preciso pagar até sexta.',
      customerId: customer.id,
    },
  })

  await prisma.ticket.upsert({
    where: { id: TICKET_PERFIL },
    update: {},
    create: {
      id: TICKET_PERFIL,
      title: 'Erro ao salvar o perfil',
      description: 'Ao alterar o telefone no perfil aparece a mensagem "erro inesperado".',
      status: 'in_progress',
      category: 'technical',
      priority: 'medium',
      triageStatus: 'done',
      customerId: customer.id,
      assigneeId: agent.id,
      replies: {
        create: [{ authorId: agent.id, body: 'Oi, Carlos! Já estamos olhando o problema.' }],
      },
    },
  })

  await prisma.ticket.upsert({
    where: { id: TICKET_SENHA },
    update: {},
    create: {
      id: TICKET_SENHA,
      title: 'Dúvida sobre troca de senha',
      description: 'Qual o tamanho mínimo de senha que o sistema aceita?',
      status: 'resolved',
      category: 'account',
      priority: 'low',
      triageStatus: 'done',
      customerId: customer.id,
      assigneeId: agent.id,
      replies: {
        create: [
          { authorId: agent.id, body: 'A senha precisa ter pelo menos 8 caracteres.' },
          { authorId: customer.id, body: 'Obrigado!' },
        ],
      },
    },
  })

  console.log(`seed ok: ${admin.email}, ${agent.email}, ${customer.email}`)
}

main()
  .catch((err) => {
    console.error(err)
    process.exit(1)
  })
  .finally(() => prisma.$disconnect())
