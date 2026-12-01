const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const root = path.join(__dirname, "..");

test("P1 centraliza rotas, horários, Monte Sua e adicionais no backend", () => {
  const appsScriptDir = path.join(root, "apps-script");
  const code = fs.readdirSync(appsScriptDir)
    .filter(nome => nome.endsWith(".gs"))
    .sort()
    .map(nome => fs.readFileSync(path.join(appsScriptDir, nome), "utf8"))
    .join("\n\n");
  assert.match(code, /CHAVE_CONFIG_OPERACIONAL_/);
  assert.match(code, /function obterConfiguracaoOperacional\(/);
  assert.match(code, /function salvarConfiguracaoOperacional\(/);
  assert.match(code, /const configOperacional = JSON\.parse\(obterConfiguracaoOperacional\(\)\)/);
  assert.match(code, /const valorAdicional = Number\(configOperacional\.adicionais/);
  assert.match(code, /function precoMonteSua_\(nome\)[\s\S]{0,400}obterConfiguracaoOperacional/);
});

test("cardápio consome configuração operacional dinâmica", () => {
  const html = fs.readFileSync(path.join(root, "frontend/cliente.html"), "utf8");
  assert.match(html, /let precosMonteSua = \{/);
  assert.match(html, /let rotasDaSemana = \{/);
  assert.match(html, /function carregarConfiguracaoOperacional\(/);
  assert.match(html, /\.obterConfiguracaoOperacional\(\)/);
  assert.match(html, /Object\.keys\(precosMonteSua\)/);
  assert.match(html, /regraOperacionalDoDia/);
});

test("painel administrativo possui editor operacional", () => {
  const config = fs.readFileSync(path.join(root, "frontend/config-operacional.js"), "utf8");
  const loader = fs.readFileSync(path.join(root, "frontend/configuracao.js"), "utf8");
  assert.match(config, /Horários e rotas/);
  assert.match(config, /salvarConfiguracaoOperacional/);
  assert.match(config, /opMonteLinhas/);
  assert.match(config, /opAdicionaisSalgado/);
  assert.match(loader, /config-operacional\.js/);
});

test("menu separa horários e rotas do editor do cardápio", () => {
  const html = fs.readFileSync(path.join(root, "frontend/index.html"), "utf8");
  const config = fs.readFileSync(path.join(root, "frontend/config-operacional.js"), "utf8");
  const submenu = html.match(/<div id="sub-configuracao"[^>]*>([^]*?)<\/div>/)[1];
  assert.match(submenu, /abrirRestrito\('operacional'\)">🗓️ Operacional Tapimóvel/);
  assert.match(html, /acao === 'operacional'\) mudarTela\('view-operacional'\)/);
  assert.match(config, /operacional\.insertAdjacentHTML\("beforeend", `\s*<form id="configAgendaForm"/);
  assert.match(config, /cardapio\.insertAdjacentHTML\("beforeend", `\s*<form id="configOpCardapioForm"/);
});

test("salvar uma seção usa os dados atuais da outra seção", () => {
  const config = fs.readFileSync(path.join(root, "frontend/config-operacional.js"), "utf8");
  const salvar = config.slice(config.indexOf("  const camposPorSecao"), config.indexOf("  function montar()"));
  const servidor = {
    versao: 1,
    horarios: { 1: { ativo: true, inicio: "18:00", fim: "22:00" } },
    rotas: { 1: ["ROTA MAIS RECENTE"] },
    monteSua: { combinacoes: { Base: { Queijo: 16 } } },
    adicionais: { valor: 4, salgado: ["ALHO"], doce: [] }
  };
  let enviado;
  let falharLeitura = false;
  const runner = {
    withSuccessHandler(handler) { return Object.assign(Object.create(this), { sucesso: handler }); },
    withFailureHandler(handler) { this.falha = handler; return this; },
    obterConfiguracaoOperacional() {
      if (falharLeitura) this.falha(new Error("Sem conexão"));
      else this.sucesso(JSON.stringify(servidor));
    },
    salvarConfiguracaoOperacional(json) {
      enviado = JSON.parse(json);
      this.sucesso(json);
    }
  };
  const botoes = [{ disabled: false }, { disabled: false }];
  const campos = { disabled: false };
  const status = { textContent: "" };
  const elemento = { preventDefault() {}, currentTarget: { querySelector: seletor => seletor === "fieldset" ? campos : status } };
  const contexto = vm.createContext({
    elemento, google: { script: { run: runner } }, window: { TapimovelAuth: { getSession: () => ({ nome: "Teste" }) } },
    document: { querySelectorAll: () => botoes }
  });
  vm.runInContext(salvar, contexto);
  vm.runInContext('salvarSecao(elemento, "agenda", () => ({ horarios: {}, rotas: { 1: ["NOVA ROTA"] } }), () => {})', contexto);
  assert.deepEqual(enviado.rotas, { 1: ["NOVA ROTA"] });
  assert.deepEqual(enviado.monteSua, servidor.monteSua);
  assert.deepEqual(enviado.adicionais, servidor.adicionais);
  vm.runInContext('salvarSecao(elemento, "cardapio", () => ({ monteSua: { combinacoes: {} }, adicionais: { valor: 5 } }), () => {})', contexto);
  assert.deepEqual(enviado.horarios, servidor.horarios);
  assert.deepEqual(enviado.rotas, servidor.rotas);
  assert.equal(enviado.adicionais.valor, 5);
  enviado = undefined;
  falharLeitura = true;
  vm.runInContext('salvarSecao(elemento, "agenda", () => ({}), () => {})', contexto);
  assert.equal(enviado, undefined);
  assert.match(status.textContent, /Sem conexão/);
  assert.equal(campos.disabled, false);
  assert.ok(botoes.every(botao => !botao.disabled));
});
