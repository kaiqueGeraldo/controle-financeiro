export function validarEmail(email: string, exigirDominio = true) {
  if (!email) return "O e-mail é obrigatório.";
  if (!email.includes("@") || email.length < 5)
    return "Digite um e-mail válido.";
  if (exigirDominio) {
    const parts = email.split("@");
    const local = parts[0];
    const labels = (parts[1] ?? "").split(".");
    if (parts.length !== 2 || email.length > 254 || local.length > 64 ||
        /\s/.test(email) || local.startsWith(".") || local.endsWith(".") || local.includes("..") ||
        labels.length < 2 || labels.some(label => !/^[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?$/.test(label)) ||
        !/^[a-zA-Z]{2,63}$/.test(labels[labels.length - 1]))
      return "Informe um e-mail com domínio completo, como nome@exemplo.com.";
  }
  return "";
}

export function validarSenha(
  senha: string,
  confirmarSenha: string,
  prefixo: "senha" | "novaSenha" = "senha"
) {
  const errors: { [key: string]: string } = {};

  const senhaLabel = prefixo;
  const confirmarLabel =
    prefixo === "senha" ? "confirmarSenha" : "confirmarNovaSenha";

  if (!senha) {
    errors[senhaLabel] = "A senha é obrigatória.";
  } else {
    if (senha.length < 8) {
      errors[senhaLabel] = "A senha deve ter no mínimo 8 caracteres.";
    }
    if (!/[A-Z]/.test(senha)) {
      errors[senhaLabel] =
        "A senha deve conter pelo menos uma letra maiúscula.";
    }
    if (!/[a-z]/.test(senha)) {
      errors[senhaLabel] =
        "A senha deve conter pelo menos uma letra minúscula.";
    }
    if (!/[0-9]/.test(senha)) {
      errors[senhaLabel] = "A senha deve conter pelo menos um número.";
    }
  }

  if (!confirmarSenha) {
    errors[confirmarLabel] = "Confirme a senha.";
  }

  if (senha && confirmarSenha && senha !== confirmarSenha) {
    errors[senhaLabel] = "As senhas não coincidem.";
    errors[confirmarLabel] = "As senhas não coincidem.";
  }

  return errors;
}

export function validarNome(nome: string) {
  if (!nome || nome.trim() === "") return "O nome é obrigatório.";
  if (nome.trim().length < 2) return "O nome deve ter pelo menos 2 caracteres.";
  return "";
}

export function validarToken(token: string) {
  if (!token) return "O token é obrigatório.";
  return "";
}
