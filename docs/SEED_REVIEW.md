# Revisão do seed: 200 alimentos iniciais

> Gerado por `npm run seed:review -w backend`. **Não edite este arquivo à mão**: altere `backend/seeds/data/foods.js` e gere de novo.

## Como ler

- **177 alimentos vêm da TACO** (Tabela Brasileira de Composição de Alimentos, 4ª ed., NEPA/UNICAMP): o valor energético é o oficial, arredondado para inteiro como na publicação. O nº da TACO está na coluna "Fonte".
- **23 alimentos NÃO existem na TACO** (pizza, hot-dog, salsicha, leite fluido, etc.): o valor é uma **estimativa típica**, revisada e **aprovada em 2026-12-07** (faixas conferidas em revisão externa, **não em fonte primária**). Entram no banco como source = estimate, confidence = medium e needs_review = false. O admin pode substituir por TBCA ou rótulo a qualquer momento.
- **Energia** é por 100 g (sólidos) ou por 100 ml (líquidos, tratados como 1 ml ≈ 1 g, como a própria TACO faz).
- **Porção típica** é só uma sugestão de medida caseira (não vem da TACO). O usuário sempre digita a quantidade real.

## 1. Estimativas aprovadas (itens fora da TACO)

Ajustes feitos na revisão de 2026-12-07 (os demais itens foram confirmados sem alteração):

| Alimento | Antes | Agora | Motivo |
|---|---:|---:|---|
| Macarrão cozido | 158 | **111** | Valor definido na revisão. **Atenção:** a TACO oficial não tem macarrão comum cozido (só cru, instantâneo e ao molho bolonhesa), então a referência é externa à TACO. Massa al dente costuma ficar mais perto de 150 a 160. |
| Salsicha cozida (tipo hot dog) | 240 | **280** | Faixa típica de 260 a 310 kcal/100 g (cerca de 130 a 155 kcal por unidade de 50 g). |
| Hot-dog completo | 240 | **270** | Pão + salsicha + molho costuma ficar entre 250 e 300 kcal/100 g. |
| Esfiha de carne | 250 | **230** | Faixa típica de 200 a 260 kcal/100 g. |

| Alimento | kcal/100 | Porção típica | kcal da porção |
|---|---:|---|---:|
| Macarrão cozido | 111 | 1 pegador (110 g) | 122 |
| Pão de forma branco | 265 | 1 fatia (25 g) | 66 |
| Pão de hambúrguer | 270 | 1 unidade (55 g) | 149 |
| Brigadeiro | 400 | 1 unidade (20 g) | 80 |
| Sorvete de creme | 207 | 1 bola (60 g) | 124 |
| Refrigerante zero ou diet | 0 | 1 lata (350 ml) | 0 |
| Suco de caixinha (néctar) | 48 | 1 copo (200 ml) | 96 |
| Vinho tinto | 85 | 1 taça (150 ml) | 128 |
| Leite integral | 61 | 1 copo (200 ml) | 122 |
| Leite desnatado | 35 | 1 copo (200 ml) | 70 |
| Bacon frito | 540 | 1 fatia (8 g) | 43 |
| Salsicha cozida (tipo hot dog) | 280 | 1 unidade (50 g) | 140 |
| Ketchup | 100 | 1 colher de sopa (15 g) | 15 |
| Pizza de mussarela | 270 | 1 fatia (110 g) | 297 |
| Pizza de calabresa | 285 | 1 fatia (110 g) | 314 |
| Hot-dog completo (pão, salsicha e molho) | 270 | 1 unidade (150 g) | 405 |
| X-burger (sanduíche de hambúrguer com queijo) | 250 | 1 unidade (180 g) | 450 |
| Misto quente | 280 | 1 unidade (110 g) | 308 |
| Nuggets de frango | 270 | 1 unidade (20 g) | 54 |
| Esfiha de carne | 230 | 1 unidade (80 g) | 184 |
| Lasanha à bolonhesa (pronta) | 160 | 1 porção (300 g) | 480 |
| Granola | 420 | 1 porção (40 g) | 168 |
| Barra de cereal | 390 | 1 unidade (25 g) | 98 |

## 2. Lista completa por grupo

### Cereais e massas (11)

| # | Alimento | kcal/100 | Porção típica | kcal da porção | Fonte |
|---:|---|---:|---|---:|---|
| 1 | Arroz branco cozido | 128 | 1 escumadeira (100 g) | 128 | TACO nº 3 |
| 2 | Arroz integral cozido | 124 | 1 escumadeira (100 g) | 124 | TACO nº 1 |
| 3 | Aveia em flocos | 394 | 1 colher de sopa (15 g) | 59 | TACO nº 7 |
| 4 | Cereal matinal de milho com açúcar | 377 | 1 xícara (30 g) | 113 | TACO nº 26 |
| 5 | Farinha de trigo | 360 | 1 colher de sopa (10 g) | 36 | TACO nº 35 |
| 6 | Macarrão instantâneo (miojo), seco antes do preparo | 436 | 1 pacote (80 g) | 349 | TACO nº 39 |
| 7 | Macarrão cozido | 111 | 1 pegador (110 g) | 122 | **ESTIMATIVA** |
| 8 | Polenta pré-cozida | 103 | 1 fatia (80 g) | 82 | TACO nº 62 |
| 9 | Pipoca com óleo | 448 | 1 porção (30 g) | 134 | TACO nº 61 |
| 10 | Granola | 420 | 1 porção (40 g) | 168 | **ESTIMATIVA** |
| 11 | Barra de cereal | 390 | 1 unidade (25 g) | 98 | **ESTIMATIVA** |

### Pães, biscoitos e bolos (11)

| # | Alimento | kcal/100 | Porção típica | kcal da porção | Fonte |
|---:|---|---:|---|---:|---|
| 12 | Pão francês | 300 | 1 unidade (50 g) | 150 | TACO nº 53 |
| 13 | Pão sovado | 311 | 1 unidade (50 g) | 156 | TACO nº 54 |
| 14 | Pão de forma integral | 253 | 1 fatia (25 g) | 63 | TACO nº 52 |
| 15 | Pão de forma branco | 265 | 1 fatia (25 g) | 66 | **ESTIMATIVA** |
| 16 | Pão de hambúrguer | 270 | 1 unidade (55 g) | 149 | **ESTIMATIVA** |
| 17 | Pão de queijo assado | 363 | 1 unidade (30 g) | 109 | TACO nº 140 |
| 18 | Torrada de pão francês | 377 | 1 unidade (8 g) | 30 | TACO nº 63 |
| 19 | Biscoito cream cracker | 432 | 1 unidade (6 g) | 26 | TACO nº 13 |
| 20 | Biscoito maisena | 443 | 1 unidade (6 g) | 27 | TACO nº 8 |
| 21 | Biscoito recheado de chocolate | 472 | 1 unidade (12 g) | 57 | TACO nº 9 |
| 22 | Bolo pronto de chocolate | 410 | 1 fatia (80 g) | 328 | TACO nº 16 |

### Leguminosas (4)

| # | Alimento | kcal/100 | Porção típica | kcal da porção | Fonte |
|---:|---|---:|---|---:|---|
| 23 | Feijão carioca cozido | 76 | 1 concha (80 g) | 61 | TACO nº 561 |
| 24 | Feijão preto cozido | 77 | 1 concha (80 g) | 62 | TACO nº 567 |
| 25 | Feijão fradinho cozido | 78 | 1 concha (80 g) | 62 | TACO nº 563 |
| 26 | Lentilha cozida | 93 | 1 concha (80 g) | 74 | TACO nº 577 |

### Oleaginosas e sementes (3)

| # | Alimento | kcal/100 | Porção típica | kcal da porção | Fonte |
|---:|---|---:|---|---:|---|
| 27 | Amendoim torrado salgado | 606 | 1 punhado (30 g) | 182 | TACO nº 558 |
| 28 | Castanha-de-caju torrada | 570 | 1 punhado (30 g) | 171 | TACO nº 588 |
| 29 | Linhaça (semente) | 495 | 1 colher de sopa (10 g) | 50 | TACO nº 594 |

### Verduras e legumes (17)

| # | Alimento | kcal/100 | Porção típica | kcal da porção | Fonte |
|---:|---|---:|---|---:|---|
| 30 | Alface crespa | 11 | 1 porção (30 g) | 3 | TACO nº 78 |
| 31 | Rúcula | 13 | 1 porção (20 g) | 3 | TACO nº 152 |
| 32 | Couve refogada | 90 | 1 colher de servir (40 g) | 36 | TACO nº 116 |
| 33 | Tomate cru | 15 | 1 unidade (120 g) | 18 | TACO nº 157 |
| 34 | Pepino cru | 10 | 1 porção (50 g) | 5 | TACO nº 142 |
| 35 | Cenoura crua | 34 | 1 porção (40 g) | 14 | TACO nº 110 |
| 36 | Cenoura cozida | 30 | 1 porção (50 g) | 15 | TACO nº 109 |
| 37 | Beterraba cozida | 32 | 1 porção (50 g) | 16 | TACO nº 97 |
| 38 | Brócolis cozido | 25 | 1 porção (60 g) | 15 | TACO nº 100 |
| 39 | Couve-flor cozida | 19 | 1 porção (60 g) | 11 | TACO nº 118 |
| 40 | Chuchu cozido | 19 | 1 porção (60 g) | 11 | TACO nº 112 |
| 41 | Abobrinha italiana cozida | 15 | 1 porção (60 g) | 9 | TACO nº 70 |
| 42 | Abóbora cabotiá cozida | 48 | 1 porção (60 g) | 29 | TACO nº 64 |
| 43 | Repolho branco cru | 17 | 1 porção (40 g) | 7 | TACO nº 149 |
| 44 | Cebola crua | 39 | 1 unidade (110 g) | 43 | TACO nº 107 |
| 45 | Alho cru | 113 | 1 dente (3 g) | 3 | TACO nº 82 |
| 46 | Berinjela cozida | 19 | 1 porção (60 g) | 11 | TACO nº 95 |

### Tubérculos e raízes (7)

| # | Alimento | kcal/100 | Porção típica | kcal da porção | Fonte |
|---:|---|---:|---|---:|---|
| 47 | Batata inglesa cozida | 52 | 1 unidade (130 g) | 68 | TACO nº 91 |
| 48 | Batata inglesa frita | 267 | 1 porção (100 g) | 267 | TACO nº 93 |
| 49 | Batata chips industrializada | 543 | 1 pacote pequeno (25 g) | 136 | TACO nº 90 |
| 50 | Batata-doce cozida | 77 | 1 unidade (130 g) | 100 | TACO nº 88 |
| 51 | Mandioca cozida | 125 | 1 pedaço (80 g) | 100 | TACO nº 129 |
| 52 | Farinha de mandioca torrada | 365 | 1 colher de sopa (10 g) | 37 | TACO nº 122 |
| 53 | Farofa de mandioca temperada *(composto)* | 406 | 1 colher de sopa (20 g) | 81 | TACO nº 131 |

### Frutas (17)

| # | Alimento | kcal/100 | Porção típica | kcal da porção | Fonte |
|---:|---|---:|---|---:|---|
| 54 | Banana prata | 98 | 1 unidade (70 g) | 69 | TACO nº 182 |
| 55 | Banana nanica | 92 | 1 unidade (90 g) | 83 | TACO nº 179 |
| 56 | Laranja pêra | 37 | 1 unidade (180 g) | 67 | TACO nº 214 |
| 57 | Maçã Fuji | 56 | 1 unidade (130 g) | 73 | TACO nº 222 |
| 58 | Mamão formosa | 45 | 1 fatia (150 g) | 68 | TACO nº 225 |
| 59 | Manga Tommy Atkins | 51 | 1 unidade (200 g) | 102 | TACO nº 231 |
| 60 | Melancia | 33 | 1 fatia (200 g) | 66 | TACO nº 235 |
| 61 | Melão | 29 | 1 fatia (150 g) | 44 | TACO nº 236 |
| 62 | Morango | 30 | 1 unidade (12 g) | 4 | TACO nº 239 |
| 63 | Pêra Williams | 53 | 1 unidade (140 g) | 74 | TACO nº 243 |
| 64 | Tangerina ponkan | 38 | 1 unidade (100 g) | 38 | TACO nº 251 |
| 65 | Uva Itália | 53 | 1 porção (100 g) | 53 | TACO nº 256 |
| 66 | Abacaxi | 48 | 1 fatia (75 g) | 36 | TACO nº 164 |
| 67 | Abacate | 96 | 1 porção (100 g) | 96 | TACO nº 163 |
| 68 | Goiaba branca | 52 | 1 unidade (120 g) | 62 | TACO nº 197 |
| 69 | Açaí (polpa congelada) | 58 | 1 porção (100 g) | 58 | TACO nº 168 |
| 70 | Limão tahiti | 32 | 1 unidade (60 g) | 19 | TACO nº 220 |

### Gorduras e óleos (4)

| # | Alimento | kcal/100 | Porção típica | kcal da porção | Fonte |
|---:|---|---:|---|---:|---|
| 71 | Azeite de oliva extra virgem | 884 | 1 colher de sopa (13 g) | 115 | TACO nº 260 |
| 72 | Óleo de soja | 884 | 1 colher de sopa (13 g) | 115 | TACO nº 272 |
| 73 | Manteiga com sal | 726 | 1 colher de chá (5 g) | 36 | TACO nº 261 |
| 74 | Margarina com sal (65% de lipídeos) | 596 | 1 colher de chá (5 g) | 30 | TACO nº 263 |

### Açúcares e doces (9)

| # | Alimento | kcal/100 | Porção típica | kcal da porção | Fonte |
|---:|---|---:|---|---:|---|
| 75 | Açúcar cristal | 387 | 1 colher de chá (5 g) | 19 | TACO nº 492 |
| 76 | Mel de abelha | 309 | 1 colher de sopa (20 g) | 62 | TACO nº 507 |
| 77 | Chocolate ao leite | 540 | 1 barra pequena (25 g) | 135 | TACO nº 495 |
| 78 | Achocolatado em pó | 401 | 1 colher de sopa (15 g) | 60 | TACO nº 491 |
| 79 | Doce de leite cremoso | 306 | 1 colher de sopa (20 g) | 61 | TACO nº 501 |
| 80 | Leite condensado | 313 | 1 colher de sopa (20 g) | 63 | TACO nº 453 |
| 81 | Paçoca de amendoim | 487 | 1 unidade (20 g) | 97 | TACO nº 579 |
| 82 | Brigadeiro | 400 | 1 unidade (20 g) | 80 | **ESTIMATIVA** |
| 83 | Sorvete de creme | 207 | 1 bola (60 g) | 124 | **ESTIMATIVA** |

### Bebidas (12)

| # | Alimento | kcal/100 | Porção típica | kcal da porção | Fonte |
|---:|---|---:|---|---:|---|
| 84 | Café coado (sem açúcar) | 9 /ml | 1 xícara pequena (50 ml) | 5 | TACO nº 471 |
| 85 | Cerveja pilsen | 41 /ml | 1 lata (350 ml) | 144 | TACO nº 474 |
| 86 | Chá preto | 2 /ml | 1 xícara (200 ml) | 4 | TACO nº 477 |
| 87 | Chá mate | 3 /ml | 1 copo (200 ml) | 6 | TACO nº 476 |
| 88 | Água de coco | 22 /ml | 1 copo (200 ml) | 44 | TACO nº 478 |
| 89 | Refrigerante de cola | 34 /ml | 1 lata (350 ml) | 119 | TACO nº 480 |
| 90 | Refrigerante de guaraná | 39 /ml | 1 lata (350 ml) | 137 | TACO nº 481 |
| 91 | Leite achocolatado | 83 /ml | 1 copo (200 ml) | 166 | TACO nº 455 |
| 92 | Suco de laranja pêra | 33 /ml | 1 copo (200 ml) | 66 | TACO nº 215 |
| 93 | Refrigerante zero ou diet | 0 /ml | 1 lata (350 ml) | 0 | **ESTIMATIVA** |
| 94 | Suco de caixinha (néctar) | 48 /ml | 1 copo (200 ml) | 96 | **ESTIMATIVA** |
| 95 | Vinho tinto | 85 /ml | 1 taça (150 ml) | 128 | **ESTIMATIVA** |

### Laticínios (13)

| # | Alimento | kcal/100 | Porção típica | kcal da porção | Fonte |
|---:|---|---:|---|---:|---|
| 96 | Leite integral | 61 /ml | 1 copo (200 ml) | 122 | **ESTIMATIVA** |
| 97 | Leite desnatado | 35 /ml | 1 copo (200 ml) | 70 | **ESTIMATIVA** |
| 98 | Creme de leite | 221 | 1 colher de sopa (15 g) | 33 | TACO nº 447 |
| 99 | Iogurte natural | 51 | 1 pote (170 g) | 87 | TACO nº 448 |
| 100 | Iogurte natural desnatado | 41 | 1 pote (170 g) | 70 | TACO nº 449 |
| 101 | Iogurte sabor morango | 70 | 1 pote (170 g) | 119 | TACO nº 451 |
| 102 | Queijo minas frescal | 264 | 1 fatia (30 g) | 79 | TACO nº 461 |
| 103 | Queijo minas meia cura | 321 | 1 fatia (30 g) | 96 | TACO nº 462 |
| 104 | Queijo mussarela | 330 | 1 fatia (20 g) | 66 | TACO nº 463 |
| 105 | Queijo parmesão | 453 | 1 colher de sopa (10 g) | 45 | TACO nº 464 |
| 106 | Queijo prato | 360 | 1 fatia (20 g) | 72 | TACO nº 467 |
| 107 | Requeijão cremoso | 257 | 1 colher de sopa (30 g) | 77 | TACO nº 468 |
| 108 | Ricota | 140 | 1 fatia (40 g) | 56 | TACO nº 469 |

### Ovos (3)

| # | Alimento | kcal/100 | Porção típica | kcal da porção | Fonte |
|---:|---|---:|---|---:|---|
| 109 | Ovo de galinha cozido | 146 | 1 unidade (50 g) | 73 | TACO nº 488 |
| 110 | Ovo de galinha frito | 240 | 1 unidade (50 g) | 120 | TACO nº 490 |
| 111 | Omelete de queijo *(composto)* | 268 | 1 unidade (100 g) | 268 | TACO nº 484 |

### Carne bovina (20)

| # | Alimento | kcal/100 | Porção típica | kcal da porção | Fonte |
|---:|---|---:|---|---:|---|
| 112 | Carne moída de acém cozida | 212 | 1 colher de servir (50 g) | 106 | TACO nº 326 |
| 113 | Acém cozido (sem gordura) | 215 | 1 porção (100 g) | 215 | TACO nº 328 |
| 114 | Contra-filé grelhado (sem gordura) | 194 | 1 bife (100 g) | 194 | TACO nº 346 |
| 115 | Contra-filé grelhado (com gordura) | 278 | 1 bife (100 g) | 278 | TACO nº 344 |
| 116 | Costela bovina assada | 373 | 1 porção (100 g) | 373 | TACO nº 347 |
| 117 | Coxão duro cozido (sem gordura) | 217 | 1 porção (100 g) | 217 | TACO nº 349 |
| 118 | Coxão mole cozido (sem gordura) | 219 | 1 porção (100 g) | 219 | TACO nº 351 |
| 119 | Cupim assado | 330 | 1 porção (100 g) | 330 | TACO nº 353 |
| 120 | Fígado bovino grelhado | 225 | 1 bife (100 g) | 225 | TACO nº 356 |
| 121 | Filé mignon grelhado (sem gordura) | 220 | 1 porção (100 g) | 220 | TACO nº 358 |
| 122 | Fraldinha cozida (com gordura) | 338 | 1 porção (100 g) | 338 | TACO nº 361 |
| 123 | Maminha grelhada | 153 | 1 porção (100 g) | 153 | TACO nº 368 |
| 124 | Alcatra grelhada (miolo, sem gordura) | 241 | 1 porção (100 g) | 241 | TACO nº 370 |
| 125 | Patinho grelhado (sem gordura) | 219 | 1 bife (100 g) | 219 | TACO nº 377 |
| 126 | Picanha grelhada (com gordura) | 289 | 1 porção (100 g) | 289 | TACO nº 381 |
| 127 | Picanha grelhada (sem gordura) | 238 | 1 porção (100 g) | 238 | TACO nº 383 |
| 128 | Carne seca cozida | 313 | 1 porção (100 g) | 313 | TACO nº 384 |
| 129 | Contra-filé à milanesa *(composto)* | 352 | 1 unidade (100 g) | 352 | TACO nº 340 |
| 130 | Almôndega bovina frita *(composto)* | 272 | 1 unidade (30 g) | 82 | TACO nº 331 |
| 131 | Hambúrguer bovino grelhado (só a carne) | 210 | 1 unidade (80 g) | 168 | TACO nº 417 |

### Carne suína (4)

| # | Alimento | kcal/100 | Porção típica | kcal da porção | Fonte |
|---:|---|---:|---|---:|---|
| 132 | Bisteca suína grelhada | 280 | 1 unidade (100 g) | 280 | TACO nº 429 |
| 133 | Costela suína assada | 402 | 1 porção (100 g) | 402 | TACO nº 430 |
| 134 | Lombo suíno assado | 210 | 1 fatia (80 g) | 168 | TACO nº 432 |
| 135 | Pernil suíno assado | 262 | 1 porção (100 g) | 262 | TACO nº 435 |

### Aves (9)

| # | Alimento | kcal/100 | Porção típica | kcal da porção | Fonte |
|---:|---|---:|---|---:|---|
| 136 | Coxa de frango com pele assada | 215 | 1 unidade (90 g) | 194 | TACO nº 396 |
| 137 | Coxa de frango sem pele cozida | 167 | 1 unidade (80 g) | 134 | TACO nº 398 |
| 138 | Sobrecoxa de frango sem pele assada | 233 | 1 unidade (100 g) | 233 | TACO nº 413 |
| 139 | Peito de frango grelhado (sem pele) | 159 | 1 filé (120 g) | 191 | TACO nº 410 |
| 140 | Peito de frango cozido (sem pele) | 163 | 1 filé (120 g) | 196 | TACO nº 408 |
| 141 | Frango inteiro assado (sem pele) | 187 | 1 porção (100 g) | 187 | TACO nº 403 |
| 142 | Filé de frango à milanesa *(composto)* | 221 | 1 unidade (100 g) | 221 | TACO nº 401 |
| 143 | Coração de frango grelhado | 207 | 1 espetinho (40 g) | 83 | TACO nº 395 |
| 144 | Peru assado | 163 | 1 fatia (30 g) | 49 | TACO nº 425 |

### Embutidos (10)

| # | Alimento | kcal/100 | Porção típica | kcal da porção | Fonte |
|---:|---|---:|---|---:|---|
| 145 | Toucinho frito | 697 | 1 fatia (10 g) | 70 | TACO nº 445 |
| 146 | Bacon frito | 540 | 1 fatia (8 g) | 43 | **ESTIMATIVA** |
| 147 | Apresuntado | 129 | 1 fatia (15 g) | 19 | TACO nº 323 |
| 148 | Presunto (sem capa de gordura) | 94 | 1 fatia (15 g) | 14 | TACO nº 439 |
| 149 | Mortadela | 269 | 1 fatia (15 g) | 40 | TACO nº 424 |
| 150 | Salame | 398 | 1 fatia (10 g) | 40 | TACO nº 443 |
| 151 | Linguiça de frango frita | 245 | 1 gomo (60 g) | 147 | TACO nº 419 |
| 152 | Linguiça de porco frita | 280 | 1 gomo (60 g) | 168 | TACO nº 422 |
| 153 | Linguiça de porco grelhada | 296 | 1 gomo (60 g) | 178 | TACO nº 423 |
| 154 | Salsicha cozida (tipo hot dog) | 280 | 1 unidade (50 g) | 140 | **ESTIMATIVA** |

### Peixes e frutos do mar (11)

| # | Alimento | kcal/100 | Porção típica | kcal da porção | Fonte |
|---:|---|---:|---|---:|---|
| 155 | Salmão grelhado | 243 | 1 filé (120 g) | 292 | TACO nº 317 |
| 156 | Merluza frita (filé) | 192 | 1 filé (100 g) | 192 | TACO nº 303 |
| 157 | Pescada frita (filé) | 154 | 1 filé (100 g) | 154 | TACO nº 308 |
| 158 | Pintado grelhado | 152 | 1 filé (120 g) | 182 | TACO nº 313 |
| 159 | Abadejo grelhado | 130 | 1 filé (100 g) | 130 | TACO nº 276 |
| 160 | Bacalhau refogado | 140 | 1 porção (100 g) | 140 | TACO nº 280 |
| 161 | Atum em conserva (óleo) | 166 | 1 lata (120 g) | 199 | TACO nº 277 |
| 162 | Sardinha em conserva (óleo) | 285 | 1 lata (90 g) | 257 | TACO nº 319 |
| 163 | Sardinha frita | 257 | 1 unidade (40 g) | 103 | TACO nº 320 |
| 164 | Camarão cozido | 90 | 1 porção (100 g) | 90 | TACO nº 284 |
| 165 | Camarão frito | 231 | 1 porção (100 g) | 231 | TACO nº 286 |

### Pratos preparados (17)

| # | Alimento | kcal/100 | Porção típica | kcal da porção | Fonte |
|---:|---|---:|---|---:|---|
| 166 | Arroz carreteiro *(composto)* | 154 | 1 prato (200 g) | 308 | TACO nº 526 |
| 167 | Baião de dois *(composto)* | 136 | 1 prato (200 g) | 272 | TACO nº 527 |
| 168 | Cuscuz de milho cozido *(composto)* | 113 | 1 porção (100 g) | 113 | TACO nº 533 |
| 169 | Cuscuz paulista *(composto)* | 142 | 1 porção (100 g) | 142 | TACO nº 534 |
| 170 | Estrogonofe de carne *(composto)* | 173 | 1 porção (150 g) | 260 | TACO nº 537 |
| 171 | Estrogonofe de frango *(composto)* | 157 | 1 porção (150 g) | 236 | TACO nº 538 |
| 172 | Feijão tropeiro *(composto)* | 152 | 1 porção (150 g) | 228 | TACO nº 539 |
| 173 | Feijoada *(composto)* | 117 | 1 prato (250 g) | 293 | TACO nº 540 |
| 174 | Macarrão ao molho bolonhesa *(composto)* | 120 | 1 prato (250 g) | 300 | TACO nº 542 |
| 175 | Salada de legumes com maionese *(composto)* | 96 | 1 porção (100 g) | 96 | TACO nº 545 |
| 176 | Salpicão de frango *(composto)* | 148 | 1 porção (100 g) | 148 | TACO nº 547 |
| 177 | Tapioca com manteiga *(composto)* | 348 | 1 unidade (80 g) | 278 | TACO nº 551 |
| 178 | Vaca atolada *(composto)* | 145 | 1 prato (250 g) | 363 | TACO nº 553 |
| 179 | Virado à paulista *(composto)* | 307 | 1 prato (300 g) | 921 | TACO nº 555 |
| 180 | Yakisoba *(composto)* | 113 | 1 prato (300 g) | 339 | TACO nº 556 |
| 181 | Salada de legumes cozida no vapor *(composto)* | 35 | 1 porção (100 g) | 35 | TACO nº 546 |
| 182 | Bife à cavalo *(composto)* | 291 | 1 unidade (200 g) | 582 | TACO nº 529 |

### Molhos e condimentos (5)

| # | Alimento | kcal/100 | Porção típica | kcal da porção | Fonte |
|---:|---|---:|---|---:|---|
| 183 | Molho de tomate industrializado | 38 | 1 colher de sopa (30 g) | 11 | TACO nº 159 |
| 184 | Maionese tradicional | 302 | 1 colher de sopa (15 g) | 45 | TACO nº 524 |
| 185 | Shoyu | 61 /ml | 1 colher de sopa (15 ml) | 9 | TACO nº 518 |
| 186 | Leite de coco | 166 /ml | 1 colher de sopa (15 ml) | 25 | TACO nº 523 |
| 187 | Ketchup | 100 | 1 colher de sopa (15 g) | 15 | **ESTIMATIVA** |

### Lanches e fast food (13)

| # | Alimento | kcal/100 | Porção típica | kcal da porção | Fonte |
|---:|---|---:|---|---:|---|
| 188 | Pastel de carne frito *(composto)* | 388 | 1 unidade (100 g) | 388 | TACO nº 56 |
| 189 | Pastel de queijo frito *(composto)* | 422 | 1 unidade (100 g) | 422 | TACO nº 58 |
| 190 | Coxinha de frango frita *(composto)* | 283 | 1 unidade (80 g) | 226 | TACO nº 386 |
| 191 | Empada de frango *(composto)* | 358 | 1 unidade (60 g) | 215 | TACO nº 389 |
| 192 | Quibe frito *(composto)* | 254 | 1 unidade (80 g) | 203 | TACO nº 442 |
| 193 | Pizza de mussarela *(composto)* | 270 | 1 fatia (110 g) | 297 | **ESTIMATIVA** |
| 194 | Pizza de calabresa *(composto)* | 285 | 1 fatia (110 g) | 314 | **ESTIMATIVA** |
| 195 | Hot-dog completo (pão, salsicha e molho) *(composto)* | 270 | 1 unidade (150 g) | 405 | **ESTIMATIVA** |
| 196 | X-burger (sanduíche de hambúrguer com queijo) *(composto)* | 250 | 1 unidade (180 g) | 450 | **ESTIMATIVA** |
| 197 | Misto quente *(composto)* | 280 | 1 unidade (110 g) | 308 | **ESTIMATIVA** |
| 198 | Nuggets de frango *(composto)* | 270 | 1 unidade (20 g) | 54 | **ESTIMATIVA** |
| 199 | Esfiha de carne *(composto)* | 230 | 1 unidade (80 g) | 184 | **ESTIMATIVA** |
| 200 | Lasanha à bolonhesa (pronta) *(composto)* | 160 | 1 porção (300 g) | 480 | **ESTIMATIVA** |

## 3. Cobertura

- Alimentos: **200** | Nomes alternativos (busca): **372**
- Compostos: **35** | Simples: **165**

