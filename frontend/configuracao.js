(function () {
  "use strict";

  var responsavelAtual = "";
  var categorias = {
    salgadas: "Salgadas",
    especiais: "Especiais",
    doces_tradicionais: "Doces tradicionais",
    doces_avela: "Doces · Avelã",
    doces_nutella: "Doces · Nutella",
    bebidas: "Bebidas"
  };

  function escapar(valor) {
    return String(valor == null ? "" : valor)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#039;");
  }

  function moeda(valor) {
    return Number(valor || 0).toLocaleString("pt-BR", {
      style: "currency",
      currency: "BRL"
    });
  }

  function listarCatalogo() {
    var itens = [];
    Object.keys(categorias).forEach(function (categoria) {
      (bdCatalogo[categoria] || []).forEach(function (item) {
        itens.push(Object.assign({ categoria: categoria }, item));
      });
    });
    return itens;
  }

  function atualizarCatalogo(resposta) {
    var catalogo = JSON.parse(resposta || "{}");
    TapimovelCatalogo.substituir(bdCatalogo, catalogo);
    itensIndisponiveis = itensIndisponiveis.filter(function (nome) {
      return listarCatalogo().some(function (item) { return item.nome === nome; });
    });
    renderizarConfiguracao();
    if (typeof renderizarTelaItens === "function") renderizarTelaItens();
    if (typeof renderizarCatalogo === "function") renderizarCatalogo(abaAtivaCatalogo);
  }

  window.solicitarAcessoConfiguracao = function () {
    fecharMenuLateral();
    var modal = document.getElementById("modalIdentificacaoConfig");
    var campo = document.getElementById("configResponsavel");
    campo.value = responsavelAtual;
    modal.style.display = "flex";
    setTimeout(function () { campo.focus(); }, 80);
  };

  window.fecharIdentificacaoConfiguracao = function () {
    document.getElementById("modalIdentificacaoConfig").style.display = "none";
  };

  window.confirmarIdentificacaoConfiguracao = function () {
    var campo = document.getElementById("configResponsavel");
    var nome = campo.value.trim().replace(/\s+/g, " ");
    if (nome.length < 2) {
      mostrarAlerta("Informe seu nome para acessar a configuração.");
      return;
    }
    var botao = document.querySelector("#modalIdentificacaoConfig .btn-acao:not(.btn-limpar)");
    botao.disabled = true;
    botao.textContent = "Registrando acesso...";
    google.script.run
      .withSuccessHandler(function (resposta) {
        responsavelAtual = nome;
        atualizarCatalogo(resposta);
        document.getElementById("configResponsavelAtual").textContent = responsavelAtual;
        fecharIdentificacaoConfiguracao();
        mudarTela("view-configuracao");
        botao.disabled = false;
        botao.textContent = "Entrar na configuração";
      })
      .withFailureHandler(function (erro) {
        botao.disabled = false;
        botao.textContent = "Entrar na configuração";
        mostrarAlerta("Não foi possível abrir a configuração.<br><small>" + escapar(erro.message) + "</small>");
      })
      .inicializarCatalogoConfiguracao(
        JSON.stringify(TapimovelCatalogo.copiar(bdCatalogo)),
        responsavelAtual || nome
      );
  };

  window.limparCamposSenha = function () {
    document.getElementById("configFormPinAdmin").reset();
    document.getElementById("configFormPinProducao").reset();
    document.getElementById("configPinAdminStatus").textContent = "";
  };

  window.sairConfiguracao = function () {
    responsavelAtual = "";
    document.getElementById("configResponsavelAtual").textContent = "—";
    document.getElementById("configResponsavel").value = "";
    voltarInicioAcesso();
  };

  window.salvarPinAdministrador = function (evento) {
    evento.preventDefault();
    var formulario = evento.currentTarget;
    var botao = formulario.querySelector("button[type=submit]");
    if (botao.disabled) return;
    var status = document.getElementById("configPinAdminStatus");
    var atual = document.getElementById("configPinAdminAtual").value;
    var novo = document.getElementById("configPinAdminNovo").value;
    var confirmacao = document.getElementById("configPinAdminConfirmacao");
    if (novo !== confirmacao.value) {
      status.textContent = "Os novos PINs precisam ser iguais.";
      confirmacao.focus();
      return;
    }

    formulario.reset();
    botao.disabled = true;
    status.textContent = "Alterando PIN…";
    google.script.run
      .withSuccessHandler(function () {
        botao.disabled = false;
        status.textContent = "";
        window.TapimovelAuth.clear();
        fecharModais();
        sairConfiguracao();
        mostrarLoginAdmin("PIN atualizado. Entre com o novo PIN.");
      })
      .withFailureHandler(function (erro) {
        botao.disabled = false;
        status.textContent = erro.message || "Não foi possível alterar o PIN.";
      })
      .alterarPinAdministrador(atual, novo);
  };

  window.salvarPinProducao = function (evento) {
    evento.preventDefault();
    var sessao = window.TapimovelAuth && window.TapimovelAuth.getSession
      ? window.TapimovelAuth.getSession()
      : null;
    if (!sessao || sessao.perfil !== "admin") {
      mostrarAlerta("Somente o administrador pode configurar o PIN de Produção.");
      return;
    }

    var campo = document.getElementById("configPinProducao");
    var botao = document.getElementById("configBtnSalvarPinProducao");
    var pin = String(campo.value || "").trim();
    if (!/^\d{4}$/.test(pin)) {
      mostrarAlerta("Informe exatamente 4 números para o PIN de Produção.");
      campo.focus();
      return;
    }

    campo.value = "";
    botao.disabled = true;
    botao.textContent = "Salvando...";
    google.script.run
      .withSuccessHandler(function () {
        botao.disabled = false;
        botao.textContent = "Salvar PIN";
        mostrarToast("PIN de Produção atualizado com segurança.");
      })
      .withFailureHandler(function (erro) {
        botao.disabled = false;
        botao.textContent = "Salvar PIN";
        mostrarAlerta("Não foi possível atualizar o PIN de Produção.<br><small>" + escapar(erro.message) + "</small>");
      })
      .configurarPinProducao(pin);
  };

  window.renderizarConfiguracao = function () {
    var lista = document.getElementById("configListaItens");
    if (!lista) return;
    var busca = TapimovelCatalogo.normalizarBusca(document.getElementById("configBusca").value || "");
    var itens = listarCatalogo()
      .filter(function (item) {
        return TapimovelCatalogo.correspondeBusca(item, busca, categorias[item.categoria]);
      })
      .sort(function (a, b) {
        return a.nome.localeCompare(b.nome, "pt-BR");
      });

    var totalItens = listarCatalogo().length;
    document.getElementById("configTotalItens").textContent =
      totalItens + (totalItens === 1 ? " item cadastrado" : " itens cadastrados");

    if (!itens.length) {
      lista.innerHTML = '<div class="config-vazio">Nenhum item encontrado.</div>';
      return;
    }

    lista.innerHTML = itens.map(function (item) {
      var nome = encodeURIComponent(item.nome).replace(/'/g, "%27");
      return '<article class="config-item">' +
        '<div class="config-item-info">' +
          '<span>' + escapar(categorias[item.categoria]) + '</span>' +
          '<strong>' + escapar(item.nome) + '</strong>' +
          '<p>' + escapar(item.ing || (item.tipo === "bebida" ? "Bebida" : "Sem ingredientes informados")) + '</p>' +
        '</div>' +
        '<strong class="config-item-preco">' + moeda(item.preco) + '</strong>' +
        '<div class="config-item-acoes">' +
          '<button type="button" onclick="editarItemConfiguracao(decodeURIComponent(\'' + nome + '\'))">Editar</button>' +
          '<button type="button" class="remover" onclick="confirmarRemocaoConfiguracao(decodeURIComponent(\'' + nome + '\'))">Remover</button>' +
        '</div>' +
      '</article>';
    }).join("");
  };

  window.abrirEditorConfiguracao = function () {
    if (!responsavelAtual) {
      solicitarAcessoConfiguracao();
      return;
    }
    document.getElementById("configFormItem").reset();
    document.getElementById("configNomeOriginal").value = "";
    document.getElementById("configItemCategoria").value = "salgadas";
    document.getElementById("configEditorTitulo").textContent = "Nova tapioca";
    document.getElementById("configEditorResponsavel").textContent =
      "Alteração por " + responsavelAtual;
    document.getElementById("modalEditorConfig").style.display = "flex";
    setTimeout(function () { document.getElementById("configItemNome").focus(); }, 80);
  };

  window.editarItemConfiguracao = function (nome) {
    var item = listarCatalogo().find(function (registro) { return registro.nome === nome; });
    if (!item) {
      mostrarAlerta("Este item não foi encontrado.");
      return;
    }
    document.getElementById("configFormItem").reset();
    document.getElementById("configNomeOriginal").value = item.nome;
    document.getElementById("configItemNome").value = item.nome;
    document.getElementById("configItemCategoria").value = item.categoria;
    document.getElementById("configItemPreco").value =
      Number(item.preco).toFixed(2).replace(".", ",");
    document.getElementById("configItemIngredientes").value = item.ing || "";
    document.getElementById("configEditorTitulo").textContent = "Editar item";
    document.getElementById("configEditorResponsavel").textContent =
      "Alteração por " + responsavelAtual;
    document.getElementById("modalEditorConfig").style.display = "flex";
  };

  window.fecharEditorConfiguracao = function () {
    document.getElementById("modalEditorConfig").style.display = "none";
  };

  window.salvarItemConfiguracao = function (evento) {
    evento.preventDefault();
    var categoria = document.getElementById("configItemCategoria").value;
    var precoTexto = document.getElementById("configItemPreco").value.trim()
      .replace(/\s/g, "").replace(/R\$/gi, "").replace(/\./g, "").replace(",", ".");
    var item = {
      nome: document.getElementById("configItemNome").value.trim(),
      categoria: categoria,
      preco: Number(precoTexto),
      tipo: categoria === "bebidas" ? "bebida" : "tapioca",
      ing: document.getElementById("configItemIngredientes").value.trim()
    };
    if (item.nome.length < 2 || !Number.isFinite(item.preco) || item.preco <= 0) {
      mostrarAlerta("Preencha o nome e informe um preço maior que zero.");
      return;
    }
    var original = document.getElementById("configNomeOriginal").value;
    var botao = document.getElementById("configBtnSalvar");
    botao.disabled = true;
    botao.textContent = "Salvando...";
    google.script.run
      .withSuccessHandler(function (resposta) {
        atualizarCatalogo(resposta);
        fecharEditorConfiguracao();
        botao.disabled = false;
        botao.textContent = "Salvar item";
        mostrarToast(original ? "Item atualizado no cardápio." : "Nova tapioca criada no cardápio.");
      })
      .withFailureHandler(function (erro) {
        botao.disabled = false;
        botao.textContent = "Salvar item";
        mostrarAlerta("Não foi possível salvar o item.<br><small>" + escapar(erro.message) + "</small>");
      })
      .salvarItemCatalogo(JSON.stringify(item), original, responsavelAtual);
  };

  window.confirmarRemocaoConfiguracao = function (nome) {
    mostrarConfirmacao(
      'Remover "' + nome + '" do cardápio? O item deixará de aparecer no PDV e para o cliente.',
      function () { removerItemConfiguracao(nome); },
      {
        titulo: "Remover item do cardápio",
        icone: "!",
        textoCancelar: "Cancelar",
        textoConfirmar: "Remover",
        destrutiva: true
      }
    );
  };

  function removerItemConfiguracao(nome) {
    document.getElementById("loadingText").textContent = "Removendo item do cardápio...";
    document.getElementById("loadingScreen").style.display = "flex";
    google.script.run
      .withSuccessHandler(function (resposta) {
        document.getElementById("loadingScreen").style.display = "none";
        atualizarCatalogo(resposta);
        mostrarToast("Item removido do cardápio.");
      })
      .withFailureHandler(function (erro) {
        document.getElementById("loadingScreen").style.display = "none";
        mostrarAlerta("Não foi possível remover o item.<br><small>" + escapar(erro.message) + "</small>");
      })
      .removerItemCatalogo(nome, responsavelAtual);
  }



  function carregarModuloConfiguracaoOperacional() {
    if (document.querySelector('script[data-tapimovel-config-operacional]')) return;
    var script = document.createElement('script');
    script.src = './config-operacional.js?v=20261201.2';
    script.dataset.tapimovelConfigOperacional = '1';
    document.head.appendChild(script);
  }

  window.addEventListener("DOMContentLoaded", function () {
    carregarModuloConfiguracaoOperacional();
    TapimovelCatalogo.carregar(bdCatalogo, function () {
      if (typeof renderizarCatalogo === "function" && abaAtivaCatalogo) {
        renderizarCatalogo(abaAtivaCatalogo);
      }
    });
  });
})();
