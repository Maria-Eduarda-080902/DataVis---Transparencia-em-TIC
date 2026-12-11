# Transparência de TIC · UFC

Painel público sobre os pedidos de Tecnologia da Informação e Comunicação (TIC) das unidades da Universidade Federal do Ceará (2022–2026).
Reúne mapa, gráficos de linhas, barras, dispersão e treemap, com filtros e uma simulação de corte orçamentário que atualiza todas as visualizações ao mesmo tempo.

## Acesso

- **Site (GitHub Pages):** https://maria-eduarda-080902.github.io/DataVis---Transparencia-em-TIC/
  Se o endereço não abrir, ative em *Settings → Pages → Deploy from a branch → `main` / `(root)`*.
- **Notebook no Observable:** https://observablehq.com/d/9ed12c9a79cfe86b

## Rodar localmente

Na raiz do repositório:

```
python3 -m http.server 8000
```

Abra http://localhost:8000/. É preciso um servidor, pois abrir o `index.html` direto não carrega os módulos e os dados.

Por padrão a página carrega o notebook do Observable. Para usar a cópia local (`observable/notebook.js`), defina `carregarDoObservable: false` em `assets/config.js`.
