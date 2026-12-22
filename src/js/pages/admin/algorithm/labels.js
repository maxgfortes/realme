export const REASON = {
  recommendations_off: "Recomendações desligadas",
  source_off: "Fonte desligada",
  too_distant: "Distância social acima do limite",
  too_old: "Publicação antiga demais",
  low_score: "Abaixo da nota mínima da fonte",
  exposure_cap: "Exposição máxima atingida",
  recommended_recently: "Recomendada há pouco tempo",
  author_daily_limit: "Limite diário do autor",
  notifications_off: "Notificações desligadas",
  user_opted_out: "A pessoa desligou estes avisos",
  reactivation_off: "Reativação desligada",
  away_too_long: "Ausente há tempo demais",
  attempts_reached: "Máximo de tentativas",
  quiet_hours: "Horário silencioso",
  daily_limit: "Limite do dia",
  weekly_limit: "Limite da semana",
  min_interval: "Intervalo mínimo",
  not_notifiable: "Sem categoria de notificação",
  below_notify_score: "Abaixo da nota para notificar",
  post_expired: "Publicação antiga para notificar",
  already_seen: "Já foi vista",
  already_notified: "Já foi notificada",
  already_mentioned: "Já avisada por menção",
  category_limit: "Limite da categoria",
  category_not_allowed: "Categoria não permitida na faixa",
  not_recommended: "Não foi recomendada",
  required: "Não atende ao obrigatório",
  min_score: "Abaixo da compatibilidade mínima",
  sent: "Enviada",
  nothing_relevant: "Nada relevante no momento",
  waiting_group: "Aguardando agrupamento",
  no_device: "Sem aparelho para avisar",
  run_limit: "Limite da execução",
  send_failed: "Falha no envio",
  banned: "Conta suspensa",
  deleted: "Conta apagada",
  error: "Erro"
};

export const ADJUSTMENT = {
  source: "Peso da fonte",
  learning: "Aprendizado",
  ignored: "Conteúdo ignorado",
  seen: "Conteúdo repetido",
  diversity: "Diversidade"
};

export const STATUS = {
  recommended: "Recomendada",
  sent: "Enviada",
  failed: "Falhou",
  delivered: "Entregue",
  viewed: "Visualizada",
  clicked: "Aberta",
  dismissed: "Dispensada",
  ignored: "Ignorada",
  liked: "Curtida",
  commented: "Comentada"
};

export const DISTANCE = { 1: "Amigo", 2: "Amigo de amigo", 3: "Sem ligação" };

export const reason = key => REASON[key] || key;
