# Transparência de TIC · UFC

Painel público com as visualizações do notebook do Observable sobre os pedidos de TIC da UFC:
barras, linhas, dispersão, treemap e mapa, além de filtros e de uma simulação de corte orçamentário que valem para a página inteira.

A página embute o notebook com o runtime oficial do Observable (`@observablehq/runtime`). Todas as células rodam
juntas, então mexer em um filtro ou no corte atualiza todos os gráficos ao mesmo tempo.

## Estrutura

O site é estático e fica na raiz do repositório, que é o que o GitHub Pages publica.

```
.
├── index.html              página (seções, textos e onde cada célula aparece: data-celula="...")
├── .nojekyll               diz ao GitHub Pages para servir os arquivos como estão (sem Jekyll)
├── assets/
│   ├── config.js           endereço do notebook no Observable (links "Abrir no Observable")
│   ├── app.js              carrega o notebook, indicadores, filtros ativos, legendas e explicações
│   └── estilo.css
├── observable/notebook.js  cópia do notebook exportado
├── dados/                  CSV de pedidos
└── geojsons/               mapas
```

Todos os caminhos são relativos, então o site funciona tanto em `https://<usuario>.github.io/<repositorio>/`
quanto em um domínio próprio ou numa pasta qualquer do servidor.

## Design system

A interface usa o [Padrão Digital de Governo](https://www.gov.br/ds/) (`@govbr-ds/core` 3.7.0), carregado por CDN em `index.html`
(CSS dos componentes, fonte Rawline e ícones Font Awesome). Usamos os componentes só de CSS: `br-header`, `br-card`, `br-button`,
`br-message`, `br-tag`, `br-footer` e `br-divider`. O que o DS não cobre (painel de filtros, controles do Observable Inputs, gráficos)
fica em `assets/estilo.css`, usando os tokens do DS (`--blue-warm-vivid-70`, `--spacing-scale-*` etc.). O site precisa de internet para carregar esses arquivos.

## Publicar no GitHub Pages

1. Envie o repositório para o GitHub (branch `main`).
2. No GitHub: **Settings → Pages → Build and deployment → Source: Deploy from a branch**.
3. Escolha a branch **`main`** e a pasta **`/ (root)`** e salve.
4. Em alguns minutos o site fica em `https://<usuario>.github.io/<repositorio>/`.

## Ligar ao notebook do Observable

Em `assets/config.js`, preencha `notebook` com o endereço do notebook (por exemplo `"@usuario/transparencia-de-tic"`
ou `"d/1a2b3c4d5e6f7a8b"`). Cada visualização ganha um botão **Abrir no Observable ↗** que leva à célula correspondente.
Com `carregarDoObservable: true`, a página carrega o notebook direto do Observable em vez da cópia local.

## Atualizar depois de mudar o notebook ou os dados

Substitua os arquivos correspondentes e faça o commit:

| O que mudou | Arquivo a substituir |
|---|---|
| Notebook exportado do Observable | `observable/notebook.js` |
| Base de pedidos | `dados/pedidos_ufc_limpo.csv` |
| Mapas | `geojsons/` |

## Testar localmente

Na raiz do repositório:

```
python3 -m http.server 8000      # depois abra http://localhost:8000/
```

É preciso um servidor (não basta abrir o `index.html`), porque a página carrega módulos e arquivos de dados.
Dica: `?corte=25` no endereço abre a página já com um corte simulado de 25% (bom para compartilhar um cenário).
