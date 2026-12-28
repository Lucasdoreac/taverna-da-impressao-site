const TEXTOS = {
  BANCO_FORA: 'A loja está sem contato com o estoque agora. Tente de novo em instantes; seu carrinho continua guardado.',
  ERRO_INTERNO: 'Algo falhou do nosso lado. Tente de novo; nada foi cobrado.',
  NAO_ENCONTRADO: 'Isso não existe aqui.',
  METODO_INVALIDO: 'Pedido inválido.',
  ORIGEM_INVALIDA: 'Este pedido não partiu da loja. Recarregue a página e tente de novo.',
  FORMATO_INVALIDO: 'Os dados chegaram em um formato inválido.',
  GRANDE_DEMAIS: 'O arquivo passa do limite de 2 MB.',
  MUITAS_TENTATIVAS: 'Foram muitas tentativas seguidas. Espere um minuto e tente de novo.',
  ENTRE_NA_CONTA: 'Entre na sua conta para continuar.',
  SEM_PERMISSAO: 'Sua conta não tem permissão para isso.',
  EMAIL_INVALIDO: 'Confira o e-mail digitado.',
  SENHA_CURTA: 'A senha precisa ter de 8 a 72 caracteres.',
  LOGIN_INVALIDO: 'E-mail ou senha não conferem.',
  CONTA_NAO_CRIADA: 'Não deu para criar a conta com esses dados. Se você já tem conta, entre com a sua senha.',
  CONFIRME_EMAIL: 'Enviamos um link para o seu e-mail. Confirme a conta por ele e depois entre.',
  PRODUTO_NAO_ENCONTRADO: 'Este produto não está na loja.',
  PEDIDO_NAO_ENCONTRADO: 'Pedido não encontrado nesta conta.',
  ITENS_INVALIDOS: 'O carrinho tem um item inválido. Cada item vai de 1 a 20 unidades.',
  CARRINHO_VAZIO: 'O carrinho está vazio.',
  CHAVE_AUSENTE: 'Faltou a identificação do pedido. Recarregue a página e tente de novo.',
  CHAVE_COM_OUTROS_ITENS: 'Este envio já virou um pedido com outros itens. Confira em Minha conta.',
  PEDIDOS_FECHADOS: 'A loja não está recebendo pedidos agora.',
  MUITOS_PEDIDOS_ABERTOS: 'Você já tem 10 pedidos aguardando. Cancele um ou espere a equipe responder.',
  ESTOQUE_INSUFICIENTE: 'Um item acabou ou não tem a quantidade pedida. Ajuste o carrinho; nada foi reservado.',
  PRECO_MUDOU: 'O preço mudou enquanto você comprava. Confira o novo subtotal e confirme de novo.',
  MUDANCA_INVALIDA: 'O pedido não pode ir para essa situação a partir da atual.',
  AJUSTE_INVALIDO: 'Informe uma quantidade diferente de zero e um motivo.',
  VARIACAO_NAO_ENCONTRADA: 'Variação não encontrada.',
  ESTOQUE_FICARIA_NEGATIVO: 'A retirada é maior que o estoque atual.',
  CHAVE_COM_OUTRO_AJUSTE: 'Este envio já registrou outro ajuste. Recarregue a página.',
  PAPEL_INVALIDO: 'Escolha admin, equipe ou cliente.',
  CONTA_NAO_ENCONTRADA: 'Nenhuma conta usa este e-mail.',
  ULTIMO_ADMIN: 'A loja precisa de pelo menos um admin.',
  JA_EXISTE: 'Já existe um cadastro com esse endereço ou SKU.',
  EM_USO: 'Não dá para excluir: já aparece em pedido ou tem itens dentro. Oculte em vez de excluir.',
  CAMPO_INVALIDO: 'Um campo está vazio, longo demais ou fora do formato.',
  IMAGEM_INVALIDA: 'Envie uma imagem JPG, PNG ou WebP.',
  IMAGEM_SEM_ORIGEM: 'Descreva a imagem e diga de onde ela veio.',
}

export class Erro extends Error {
  constructor(status, codigo, detalhe) {
    super(TEXTOS[codigo] ?? TEXTOS.ERRO_INTERNO)
    Object.assign(this, { status, codigo, detalhe })
  }
}

const DO_BANCO = {
  23505: [409, 'JA_EXISTE'], 23503: [409, 'EM_USO'], 23001: [409, 'EM_USO'], 23514: [400, 'CAMPO_INVALIDO'], 23502: [400, 'CAMPO_INVALIDO'],
  22001: [400, 'CAMPO_INVALIDO'], 22003: [400, 'CAMPO_INVALIDO'], '22P02': [400, 'CAMPO_INVALIDO'], 42501: [403, 'SEM_PERMISSAO'], PGRST102: [400, 'CAMPO_INVALIDO'],
}

// Resposta de erro do Supabase → erro da loja. O texto interno do banco nunca chega ao navegador.
export function doSupabase(status, d) {
  if (status >= 500) return new Erro(503, 'BANCO_FORA')
  if (TEXTOS[d?.message]) {
    let detalhe
    try { detalhe = d.details ? JSON.parse(d.details) : undefined } catch { detalhe = d.details }
    return new Erro(status, d.message, detalhe)
  }
  if (DO_BANCO[d?.code]) return new Erro(...DO_BANCO[d.code])
  if (status === 401) return new Erro(401, 'ENTRE_NA_CONTA')
  if (status === 403 || d?.statusCode === '403') return new Erro(403, 'SEM_PERMISSAO')
  if (status === 429) return new Erro(429, 'MUITAS_TENTATIVAS')
  return new Erro(400, 'CAMPO_INVALIDO')
}

export const traduzir = (e) => (e instanceof Erro ? e : new Erro(500, 'ERRO_INTERNO'))
