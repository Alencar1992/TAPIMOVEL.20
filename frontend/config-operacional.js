(function () {
  "use strict";

  const dias = ["Segunda-feira", "Terça-feira", "Quarta-feira", "Quinta-feira", "Sexta-feira", "Sábado", "Domingo"];
  const camposPorSecao = {
    agenda: ["horarios", "rotas"],
    cardapio: ["monteSua", "adicionais"]
  };
  let salvando = false;

  function escapar(valor) {
    return String(valor ?? "").replace(/[&<>"']/g, caractere => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;"
    })[caractere]);
  }

  function linhas(valor) {
    return valor.split(/\n+/).map(linha => linha.trim()).filter(Boolean);
  }

  function interpretarConfiguracao(resposta) {
    const config = typeof resposta === "string" ? JSON.parse(resposta) : resposta;
    if (!config?.horarios || !config.rotas || !config.monteSua?.combinacoes || !config.adicionais) {
      throw new Error("Resposta incompleta da configuração.");
    }
    return config;
  }

  function renderizarAgenda(formulario, config) {
    formulario.querySelector("#opHorarios").innerHTML = dias.map((dia, indice) => {
      const chave = String(indice + 1);
      const horario = config.horarios[chave] || { ativo: false, inicio: "18:00", fim: "22:00" };
      const rotas = (config.rotas[chave] || []).join("\n");
      return `<div class="op-box" data-dia="${chave}">
        <div class="op-day-head"><strong>${dia}</strong><label><input class="op-ativo" type="checkbox" ${horario.ativo ? "checked" : ""}> Ativo</label></div>
        <div class="op-hours">
          <label>Início<input class="op-inicio" type="time" value="${escapar(horario.inicio)}" required></label>
          <label>Fim<input class="op-fim" type="time" value="${escapar(horario.fim)}" required></label>
        </div>
        <label>Rotas, uma por linha<textarea class="op-rotas" rows="5">${escapar(rotas)}</textarea></label>
      </div>`;
    }).join("");
  }

  function adicionarCombinacao(formulario, base = "", queijo = "", preco = "") {
    const linha = document.createElement("tr");
    linha.innerHTML = `<td><input class="op-base" aria-label="Base" value="${escapar(base)}"></td>
      <td><input class="op-queijo" aria-label="Queijo" value="${escapar(queijo)}"></td>
      <td><input class="op-preco" aria-label="Preço" type="number" min="0.01" step="0.01" value="${escapar(preco)}"></td>
      <td><button type="button" class="op-remove" aria-label="Remover combinação">×</button></td>`;
    linha.querySelector("button").addEventListener("click", () => linha.remove());
    formulario.querySelector("#opMonteLinhas").appendChild(linha);
  }

  function renderizarCardapio(formulario, config) {
    formulario.querySelector("#opValorAdicional").value = Number(config.adicionais.valor || 0).toFixed(2);
    formulario.querySelector("#opAdicionaisSalgado").value = (config.adicionais.salgado || []).join("\n");
    formulario.querySelector("#opAdicionaisDoce").value = (config.adicionais.doce || []).join("\n");
    formulario.querySelector("#opMonteLinhas").replaceChildren();
    for (const [base, queijos] of Object.entries(config.monteSua.combinacoes)) {
      for (const [queijo, preco] of Object.entries(queijos)) adicionarCombinacao(formulario, base, queijo, preco);
    }
  }

  function coletarAgenda(formulario) {
    const horarios = {};
    const rotas = {};
    formulario.querySelectorAll("[data-dia]").forEach(box => {
      const { dia } = box.dataset;
      horarios[dia] = {
        ativo: box.querySelector(".op-ativo").checked,
        inicio: box.querySelector(".op-inicio").value,
        fim: box.querySelector(".op-fim").value
      };
      rotas[dia] = linhas(box.querySelector(".op-rotas").value);
    });
    return { horarios, rotas };
  }

  function coletarCardapio(formulario) {
    const combinacoes = Object.create(null);
    formulario.querySelectorAll("#opMonteLinhas tr").forEach(linha => {
      const base = linha.querySelector(".op-base").value.trim();
      const queijo = linha.querySelector(".op-queijo").value.trim();
      const preco = Number(linha.querySelector(".op-preco").value);
      if (base && queijo && preco) {
        if (!combinacoes[base]) combinacoes[base] = Object.create(null);
        combinacoes[base][queijo] = preco;
      }
    });
    return {
      monteSua: { combinacoes },
      adicionais: {
        valor: Number(formulario.querySelector("#opValorAdicional").value),
        salgado: linhas(formulario.querySelector("#opAdicionaisSalgado").value),
        doce: linhas(formulario.querySelector("#opAdicionaisDoce").value)
      }
    };
  }

  function salvarSecao(evento, secao, coletar, renderizar) {
    evento.preventDefault();
    if (salvando) return;
    const formulario = evento.currentTarget;
    const campos = formulario.querySelector("fieldset");
    const status = formulario.querySelector("[role=status]");
    const alteracoes = coletar(formulario);
    salvando = true;
    campos.disabled = true;
    const botoesSalvar = document.querySelectorAll(".config-operacional-card button[type=submit]");
    botoesSalvar.forEach(botao => { botao.disabled = true; });
    status.textContent = "Salvando…";

    function concluir(mensagem) {
      campos.disabled = false;
      botoesSalvar.forEach(botao => { botao.disabled = false; });
      salvando = false;
      status.textContent = mensagem;
    }

    function falha(erro) {
      concluir("Não foi possível salvar. " + erro.message);
    }

    google.script.run.withSuccessHandler(resposta => {
      const config = interpretarConfiguracao(resposta);
      for (const chave of camposPorSecao[secao]) config[chave] = alteracoes[chave];
      const sessao = window.TapimovelAuth?.getSession();
      google.script.run.withSuccessHandler(salva => {
        renderizar(formulario, interpretarConfiguracao(salva));
        concluir("Alterações salvas.");
      }).withFailureHandler(falha).salvarConfiguracaoOperacional(JSON.stringify(config), sessao?.nome || "Administrador");
    }).withFailureHandler(falha).obterConfiguracaoOperacional();
  }

  function montar() {
    const operacional = document.getElementById("view-operacional");
    const cardapio = document.getElementById("view-configuracao");
    if (!operacional || !cardapio) return;
    const estilo = document.createElement("style");
    estilo.textContent = `
      .config-operacional-card { flex-shrink: 0; padding: clamp(12px, 2.2vw, 20px); border: 1px solid #ffffff1f; border-radius: 18px; background: #ffffff0a; }
      .config-operacional-card fieldset { min-inline-size: 0; margin: 0; padding: 0; border: 0; }
      .op-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 260px), 1fr)); gap: 14px; }
      .op-box { min-width: 0; padding: 14px; border: 1px solid #ffffff1a; border-radius: 14px; }
      .op-box label { display: block; font-size: .84rem; margin: 7px 0 4px; }
      .op-box input:not([type=checkbox]), .op-box textarea { display: block; width: 100%; min-width: 0; box-sizing: border-box; padding: 9px; border: 1px solid #ffffff2e; border-radius: 9px; background: #0003; color: inherit; }
      .op-day-head { display: flex; justify-content: space-between; align-items: center; gap: 8px; }
      .op-hours { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }
      .op-table { width: 100%; border-collapse: collapse; }
      .op-table td, .op-table th { padding: 7px; border-bottom: 1px solid #ffffff1a; }
      .op-actions { display: flex; justify-content: flex-end; margin-top: 18px; }
      .op-actions button, .op-add { padding: 11px 16px; border: 0; border-radius: 10px; font-weight: 700; cursor: pointer; }
      .op-save { background: #36c96b; color: #08210f; }
      .op-add { margin-top: 10px; background: #ffffff1f; color: inherit; }
      .config-operacional-card [role=status]:empty { display: none; }
    `;
    document.head.appendChild(estilo);
    operacional.insertAdjacentHTML("beforeend", `
      <form id="configAgendaForm" class="config-operacional-card">
        <h3>Horários e rotas</h3>
        <fieldset hidden>
          <div id="opHorarios" class="op-grid"></div>
          <div class="op-actions"><button type="submit" class="op-save">Salvar horários e rotas</button></div>
        </fieldset>
        <p role="status">Carregando horários e rotas…</p>
      </form>`);
    cardapio.insertAdjacentHTML("beforeend", `
      <form id="configOpCardapioForm" class="config-operacional-card">
        <h3>Monte Sua e adicionais</h3>
        <fieldset hidden>
          <div class="op-grid">
            <div class="op-box">
              <h4>Adicionais</h4>
              <label>Valor por adicional (R$)<input id="opValorAdicional" type="number" min="0" step="0.01"></label>
              <label>Salgados, um por linha<textarea id="opAdicionaisSalgado" rows="7"></textarea></label>
              <label>Doces, um por linha<textarea id="opAdicionaisDoce" rows="7"></textarea></label>
            </div>
            <div class="op-box">
              <h4>Monte Sua</h4>
              <div style="overflow: auto">
                <table class="op-table"><thead><tr><th>Base</th><th>Queijo</th><th>Preço</th><th></th></tr></thead><tbody id="opMonteLinhas"></tbody></table>
              </div>
              <button type="button" id="opAddCombinacao" class="op-add">+ Adicionar combinação</button>
            </div>
          </div>
          <div class="op-actions"><button type="submit" class="op-save">Salvar Monte Sua e adicionais</button></div>
        </fieldset>
        <p role="status">Carregando Monte Sua e adicionais…</p>
      </form>`);
    const agenda = document.getElementById("configAgendaForm");
    const menu = document.getElementById("configOpCardapioForm");
    agenda.addEventListener("submit", evento => salvarSecao(evento, "agenda", coletarAgenda, renderizarAgenda));
    menu.addEventListener("submit", evento => salvarSecao(evento, "cardapio", coletarCardapio, renderizarCardapio));
    menu.querySelector("#opAddCombinacao").addEventListener("click", () => adicionarCombinacao(menu));

    google.script.run.withSuccessHandler(resposta => {
      const config = interpretarConfiguracao(resposta);
      renderizarAgenda(agenda, config);
      renderizarCardapio(menu, config);
      for (const formulario of [agenda, menu]) {
        formulario.querySelector("fieldset").hidden = false;
        formulario.querySelector("[role=status]").textContent = "";
      }
    }).withFailureHandler(erro => {
      for (const formulario of [agenda, menu]) {
        formulario.querySelector("[role=status]").textContent = "Não foi possível carregar a configuração. " + erro.message;
      }
    }).obterConfiguracaoOperacional();
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", montar);
  else montar();
})();
