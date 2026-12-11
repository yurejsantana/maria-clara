-- O valor de enum só pode ser usado após o commit da migration 0010.
-- Mantém o 0800 inativo e sem validação; apenas corrige a classificação.
update canais_oficiais
set tipo = 'encaminhamento', finalidade = 'encaminhamento',
    contextos = '["fora_territorio"]'::jsonb, atualizado_em = now()
where marca = 'stone' and telefone = '0800 326 0506' and ativo = false;
