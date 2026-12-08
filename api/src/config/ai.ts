// IA em modo fake por padrão: classifica por palavras-chave e não precisa de chave.
// Só AI_MODE=openai liga a OpenAI (qualquer outro valor fica no fake, como sempre foi).
export const aiConfig = {
  mode: process.env.AI_MODE === 'openai' ? ('openai' as const) : ('fake' as const),
  openaiApiKey: process.env.OPENAI_API_KEY,
}
