// Configuração da página. Este é o único arquivo que você precisa editar para ligar o site ao seu notebook.
export const CONFIG = {
  // Endereço do notebook no Observable, sem "https://observablehq.com/".
  // Exemplos: "@seu-usuario/transparencia-de-tic"  ou  "d/1a2b3c4d5e6f7a8b" (notebook não publicado com link).
  // Com isto preenchido, cada visualização ganha um link "Abrir no Observable ↗" para a célula correspondente.
  notebook: "d/9ed12c9a79cfe86b",

  // false (recomendado): roda a cópia do notebook que está em observable/notebook.js, com os dados em dados/ e geojsons/.
  //   O site funciona mesmo que o notebook no Observable seja privado ou mude.
  // true: carrega o notebook direto do Observable (https://api.observablehq.com/<notebook>.js?v=4).
  //   Exige que o notebook esteja publicado ou compartilhado por link e que os nomes das células sejam os mesmos.
  carregarDoObservable: true
};
