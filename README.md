# Transparência de TIC · UFC

Painel público com as visualizações do notebook do Observable sobre os pedidos de TIC da UFC:
barras, linhas, dispersão, treemap e mapa, além de filtros e de uma simulação de corte orçamentário que valem para a página inteira.

A página embute o notebook com o runtime oficial do Observable (`@observablehq/runtime`). Todas as células rodam
juntas, então mexer em um filtro ou no corte atualiza todos os gráficos ao mesmo tempo.

## Estrutura

```
docs/
├── index.html              página (seções, textos e onde cada célula aparece: data-celula="...")
├── assets/
│   ├── config.js           endereço do notebook no Observable (links "Abrir no Observable")
│   ├── app.js              carrega o notebook, indicadores do topo, atalhos de corte
│   └── estilo.css
├── observable/notebook.js  cópia do notebook exportado (gerada)
├── dados/                  CSV de pedidos (gerado)
└── geojsons/               mapas (gerados)
```

## Publicar no GitHub Pages

1. Suba o repositório para o GitHub com esta pasta `docs/`.
2. No GitHub: **Settings → Pages → Build and deployment → Deploy from a branch**, escolha a branch `main` e a pasta **`/docs`**.
3. Em alguns minutos o site fica em `https://<usuario>.github.io/<repositorio>/`.

## Ligar ao notebook do Observable

Em `assets/config.js`, preencha `notebook` com o endereço do notebook (por exemplo `"@usuario/transparencia-de-tic"`
ou `"d/1a2b3c4d5e6f7a8b"`). Cada visualização ganha um botão **Abrir no Observable ↗** que leva à célula correspondente.
Com `carregarDoObservable: true`, a página carrega o notebook direto do Observable em vez da cópia local.

## Atualizar depois de mudar o notebook ou os dados

Na raiz do projeto:

```
node servidor/preparar_pages.mjs
```

Isso copia `observable/notebook.js`, `saida/pedidos_ufc_limpo.csv` e `geojsons/` para `docs/`.

## Testar localmente

```
python3 -m http.server -d docs 8000      # depois abra http://localhost:8000/
```

Dica: `?corte=25` no endereço abre a página já com um corte simulado de 25% (bom para compartilhar um cenário).
