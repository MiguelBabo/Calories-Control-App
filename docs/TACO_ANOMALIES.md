# Relatório de desalinhamentos da TACO

> Gerado por `npm run taco:report -w backend`. **Não edite à mão**: altere os dados em `backend/seeds/` e gere de novo.

## Resumo

- A TACO oficial tem **597** alimentos. **591** estão no banco (todos os que têm valor numérico de energia).
- **6** não puderam ser carregados: a fonte não traz energia (seção 1).
- **9** foram carregados mas ficaram com `needs_review = true`: a energia publicada diverge dos macronutrientes do próprio item (seção 2).
- **4** nomes tinham erro de digitação ou formatação na fonte (seção 3).
- **414** alimentos foram classificados automaticamente em grupo/unidade/tipo por palavras-chave (seção 4).

## 1. Não carregados: sem valor de energia na TACO

A planilha oficial traz `*` ou `NA` no lugar da energia. Não inventei valor: esses itens **não estão no banco**.

| Nº | Alimento | Categoria | Valor na fonte | O que existe no banco hoje |
|---:|---|---|---|---|
| 450 | Iogurte, sabor abacaxi | Leite e derivados | `*` | Há "Iogurte sabor morango" (TACO nº 451) e "Iogurte sabor pêssego" (nº 452). |
| 457 | Leite, de vaca, desnatado, UHT | Leite e derivados | `*` | Há "Leite desnatado" = 35 kcal/100 ml (estimativa aprovada, não TACO). |
| 458 | Leite, de vaca, integral | Leite e derivados | `*` | Há "Leite integral" = 61 kcal/100 ml (estimativa aprovada, não TACO). |
| 516 | Sal, dietético | Miscelâneas | `NA` | Nada. Sal não tem calorias; a TACO traz NA, não 0. |
| 517 | Sal, grosso | Miscelâneas | `NA` | Nada. Sal não tem calorias; a TACO traz NA, não 0. |
| 591 | Coco, verde, cru | Nozes e sementes | `*` | Há "Coco cru" (TACO nº 590). Coco verde (água/polpa) não tem valor na TACO. |

Você precisa pesquisar o valor correto (TBCA/rótulo) para esses 6. Quando tiver, é só me passar ou cadastrar pelo admin.

## 2. Carregados, mas sinalizados para revisão (`needs_review = true`)

Critério: comparei a energia publicada com a calculada pelos macronutrientes do mesmo item (Atwater: 4 kcal/g de proteína e carboidrato, 9 kcal/g de gordura). Sinalizei quando a diferença passa de 15 kcal **e** de 15%. O kJ publicado é coerente com a kcal em todos os itens (0 divergências).

| Nº | Alimento | kcal na TACO | kcal pelos macros | Diferença | Comentário |
|---:|---|---:|---:|---:|---|
| 220 | Limão, tahiti, cru | 32 | 49 | -17 | No banco o item aparece como "Limão tahiti" (alimento comum). Sem explicação óbvia. |
| 474 | Cerveja, pilsen | 41 | 16 | +25 | Hipótese: a TACO não tem coluna de álcool (7 kcal/g), que explicaria a diferença para mais. Não verificado. |
| 539 | Feijão tropeiro mineiro | 152 | 180 | -28 | Sem explicação óbvia: conferir na TACO/TBCA. |
| 540 | Feijoada | 117 | 140 | -23 | No banco aparece como "Feijoada" (alimento comum). Sem explicação óbvia. |
| 114 | Coentro, folhas desidratadas | 309 | 369 | -60 | Sem explicação óbvia: conferir na TACO/TBCA. |
| 128 | Jurubeba, crua | 126 | 145 | -19 | Sem explicação óbvia: conferir na TACO/TBCA. |
| 294 | Corvina grande, cozida | 100 | 117 | -17 | Sem explicação óbvia: conferir na TACO/TBCA. |
| 513 | Fermento em pó, químico | 90 | 179 | -89 | Sem explicação óbvia: conferir na TACO/TBCA. |
| 514 | Fermento, biológico, levedura, tablete | 90 | 112 | -22 | Sem explicação óbvia: conferir na TACO/TBCA. |

Observação: a divergência **não prova** que a TACO está errada (os fatores de conversão que ela usa podem ser outros). Por isso o valor da TACO foi mantido, apenas marcado com `needs_review` e `confidence = medium`.

## 3. Erros de digitação ou formatação na fonte

| Nº | Nome na planilha oficial | Nome no banco | Tratamento |
|---:|---|---|---|
| 274 | Abadejo, filé, congelado,cozido | Abadejo, filé, congelado, cozido | Espaço ausente após vírgula corrigido. |
| 472 | Cana, aguardente 1 | Cana, aguardente | Nota de rodapé "1" removida do final do nome. |
| 474 | Cerveja, pilsen 2 | Cerveja pilsen | Nota de rodapé "2" removida do final do nome. |
| 540 | L | Feijoada | Planilha oficial traz "L" no lugar do nome; PDF oficial confirma "Feijoada". |

Os números `1` e `2` que a planilha colocou no fim de "Cana, aguardente" e "Cerveja, pilsen" parecem notas de rodapé; **não verifiquei o que elas dizem**.

## 4. Classificação automática (grupo, unidade e tipo)

414 alimentos fora da lista curada foram classificados por palavras-chave do nome e da categoria da TACO. É aproximado: um admin pode corrigir o grupo depois. Estes itens **não têm porção típica** (o usuário digita a quantidade) e `is_common = false`.

- Unidade **ml**: 21 itens (bebidas, sucos, leites fluidos). A TACO dá energia por 100 g; tratei 1 ml ≈ 1 g.
- Tipo **composto**: 29 itens (categoria "Alimentos preparados", pastel, quibe, milanesa etc.).

<details><summary><strong>acucares_doces</strong> (18)</summary>

- nº 493: Açúcar, mascavo
- nº 494: Açúcar, refinado
- nº 496: Chocolate, ao leite, com castanha do Pará
- nº 497: Chocolate, ao leite, dietético
- nº 498: Chocolate, meio amargo
- nº 499: Cocada branca
- nº 500: Doce, de abóbora, cremoso
- nº 502: Geléia, mocotó, natural
- nº 503: Glicose de milho
- nº 504: Maria mole
- nº 505: Maria mole, coco queimado
- nº 506: Marmelada
- nº 508: Melado
- nº 509: Quindim
- nº 510: Rapadura
- nº 515: Gelatina, sabores variados, pó
- nº 522: Chantilly, spray, com gordura vegetal
- nº 580: Pé-de-moleque, amendoim

</details>

<details><summary><strong>aves</strong> (17)</summary>

- nº 391: Frango, asa, com pele, crua
- nº 392: Frango, caipira, inteiro, com pele, cozido
- nº 393: Frango, caipira, inteiro, sem pele, cozido
- nº 394: Frango, coração, cru
- nº 397: Frango, coxa, com pele, crua
- nº 399: Frango, coxa, sem pele, crua
- nº 400: Frango, fígado, cru
- nº 402: Frango, inteiro, com pele, cru
- nº 404: Frango, inteiro, sem pele, cozido
- nº 405: Frango, inteiro, sem pele, cru
- nº 406: Frango, peito, com pele, assado
- nº 407: Frango, peito, com pele, cru
- nº 409: Frango, peito, sem pele, cru
- nº 411: Frango, sobrecoxa, com pele, assada
- nº 412: Frango, sobrecoxa, com pele, crua
- nº 414: Frango, sobrecoxa, sem pele, crua
- nº 426: Peru, congelado, cru

</details>

<details><summary><strong>bebidas</strong> (20)</summary>

- nº 188: Caju, suco concentrado, envasado *(ml)*
- nº 209: Laranja, baía, suco *(ml)*
- nº 211: Laranja, da terra, suco *(ml)*
- nº 213: Laranja, lima, suco *(ml)*
- nº 217: Laranja, valência, suco *(ml)*
- nº 218: Limão, cravo, suco *(ml)*
- nº 219: Limão, galego, suco *(ml)*
- nº 234: Maracujá, suco concentrado, envasado *(ml)*
- nº 252: Tangerina, Poncã, suco *(ml)*
- nº 258: Uva, suco concentrado, envasado *(ml)*
- nº 470: Bebida isotônica, sabores variados *(ml)*
- nº 472: Cana, aguardente *(ml)*
- nº 473: Cana, caldo de *(ml)*
- nº 475: Chá, erva-doce, infusão 5% *(ml)*
- nº 479: Refrigerante, tipo água tônica *(ml)*
- nº 482: Refrigerante, tipo laranja *(ml)*
- nº 483: Refrigerante, tipo limão *(ml)*
- nº 511: Café, pó, torrado
- nº 512: Capuccino, pó
- nº 582: Soja, extrato solúvel, natural, fluido *(ml)*

</details>

<details><summary><strong>carne_bovina</strong> (43)</summary>

- nº 327: Carne, bovina, acém, moído, cru
- nº 329: Carne, bovina, acém, sem gordura, cru
- nº 330: Carne, bovina, almôndegas, cruas *(composto)*
- nº 332: Carne, bovina, bucho, cozido
- nº 333: Carne, bovina, bucho, cru
- nº 334: Carne, bovina, capa de contra-filé, com gordura, crua
- nº 335: Carne, bovina, capa de contra-filé, com gordura, grelhada
- nº 336: Carne, bovina, capa de contra-filé, sem gordura, crua
- nº 337: Carne, bovina, capa de contra-filé, sem gordura, grelhada
- nº 338: Carne, bovina, charque, cozido
- nº 339: Carne, bovina, charque, cru
- nº 341: Carne, bovina, contra-filé de costela, cru
- nº 342: Carne, bovina, contra-filé de costela, grelhado
- nº 343: Carne, bovina, contra-filé, com gordura, cru
- nº 345: Carne, bovina, contra-filé, sem gordura, cru
- nº 348: Carne, bovina, costela, crua
- nº 350: Carne, bovina, coxão duro, sem gordura, cru
- nº 352: Carne, bovina, coxão mole, sem gordura, cru
- nº 354: Carne, bovina, cupim, cru
- nº 355: Carne, bovina, fígado, cru
- nº 357: Carne, bovina, filé mingnon, sem gordura, cru
- nº 359: Carne, bovina, flanco, sem gordura, cozido
- nº 360: Carne, bovina, flanco, sem gordura, cru
- nº 362: Carne, bovina, fraldinha, com gordura, crua
- nº 363: Carne, bovina, lagarto, cozido
- nº 364: Carne, bovina, lagarto, cru
- nº 365: Carne, bovina, língua, cozida
- nº 366: Carne, bovina, língua, crua
- nº 367: Carne, bovina, maminha, crua
- nº 369: Carne, bovina, miolo de alcatra, sem gordura, cru
- nº 371: Carne, bovina, músculo, sem gordura, cozido
- nº 372: Carne, bovina, músculo, sem gordura, cru
- nº 373: Carne, bovina, paleta, com gordura, crua
- nº 374: Carne, bovina, paleta, sem gordura, cozida
- nº 375: Carne, bovina, paleta, sem gordura, crua
- nº 376: Carne, bovina, patinho, sem gordura, cru
- nº 378: Carne, bovina, peito, sem gordura, cozido
- nº 379: Carne, bovina, peito, sem gordura, cru
- nº 380: Carne, bovina, picanha, com gordura, crua
- nº 382: Carne, bovina, picanha, sem gordura, crua
- nº 385: Carne, bovina, seca, crua
- nº 415: Hambúrguer, bovino, cru
- nº 416: Hambúrguer, bovino, frito

</details>

<details><summary><strong>carne_suina</strong> (7)</summary>

- nº 427: Porco, bisteca, crua
- nº 428: Porco, bisteca, frita
- nº 431: Porco, costela, crua
- nº 433: Porco, lombo, cru
- nº 434: Porco, orelha, salgada, crua
- nº 436: Porco, pernil, cru
- nº 437: Porco, rabo, salgado, cru

</details>

<details><summary><strong>cereais_massas</strong> (30)</summary>

- nº 2: Arroz, integral, cru
- nº 4: Arroz, tipo 1, cru
- nº 5: Arroz, tipo 2, cozido
- nº 6: Arroz, tipo 2, cru
- nº 19: Canjica, branca, crua
- nº 20: Canjica, com leite integral
- nº 21: Cereais, milho, flocos, com sal
- nº 22: Cereais, milho, flocos, sem sal
- nº 23: Cereais, mingau, milho, infantil
- nº 24: Cereais, mistura para vitamina, trigo, cevada e aveia
- nº 25: Cereal matinal, milho
- nº 27: Creme de arroz, pó
- nº 28: Creme de milho, pó
- nº 29: Curau, milho verde
- nº 30: Curau, milho verde, mistura para
- nº 31: Farinha, de arroz, enriquecida
- nº 32: Farinha, de centeio, integral
- nº 33: Farinha, de milho, amarela
- nº 34: Farinha, de rosca
- nº 36: Farinha, láctea, de cereais
- nº 37: Lasanha, massa fresca, cozida
- nº 38: Lasanha, massa fresca, crua
- nº 40: Macarrão, trigo, cru
- nº 41: Macarrão, trigo, cru, com ovos
- nº 42: Milho, amido, cru
- nº 43: Milho, fubá, cru
- nº 44: Milho, verde, cru
- nº 45: Milho, verde, enlatado, drenado
- nº 46: Mingau tradicional, pó
- nº 47: Pamonha, barra para cozimento, pré-cozida

</details>

<details><summary><strong>embutidos</strong> (5)</summary>

- nº 418: Lingüiça, frango, crua
- nº 420: Lingüiça, frango, grelhada
- nº 421: Lingüiça, porco, crua
- nº 438: Presunto, com capa de gordura
- nº 444: Toucinho, cru

</details>

<details><summary><strong>frutas</strong> (68)</summary>

- nº 165: Abacaxi, polpa, congelada
- nº 166: Abiu, cru
- nº 167: Açaí, polpa, com xarope de guaraná e glucose
- nº 169: Acerola, crua
- nº 170: Acerola, polpa, congelada
- nº 171: Ameixa, calda, enlatada
- nº 172: Ameixa, crua
- nº 173: Ameixa, em calda, enlatada, drenada
- nº 174: Atemóia, crua
- nº 175: Banana, da terra, crua
- nº 176: Banana, doce em barra
- nº 177: Banana, figo, crua
- nº 178: Banana, maçã, crua
- nº 180: Banana, ouro, crua
- nº 181: Banana, pacova, crua
- nº 183: Cacau, cru
- nº 184: Cajá-Manga, cru
- nº 185: Cajá, polpa, congelada
- nº 186: Caju, cru
- nº 187: Caju, polpa, congelada
- nº 189: Caqui, chocolate, cru
- nº 190: Carambola, crua
- nº 191: Ciriguela, crua
- nº 192: Cupuaçu, cru
- nº 193: Cupuaçu, polpa, congelada
- nº 194: Figo, cru
- nº 195: Figo, enlatado, em calda
- nº 196: Fruta-pão, crua
- nº 198: Goiaba, doce em pasta
- nº 199: Goiaba, doce, cascão
- nº 200: Goiaba, vermelha, com casca, crua
- nº 201: Graviola, crua
- nº 202: Graviola, polpa, congelada
- nº 203: Jabuticaba, crua
- nº 204: Jaca, crua
- nº 205: Jambo, cru
- nº 206: Jamelão, cru
- nº 207: Kiwi, cru
- nº 208: Laranja, baía, crua
- nº 210: Laranja, da terra, crua
- nº 212: Laranja, lima, crua
- nº 216: Laranja, valência, crua
- nº 221: Maçã, Argentina, com casca, crua
- nº 223: Macaúba, crua
- nº 224: Mamão, doce em calda, drenado
- nº 226: Mamão, Papaia, cru
- nº 227: Mamão verde, doce em calda, drenado
- nº 228: Manga, Haden, crua
- nº 229: Manga, Palmer, crua
- nº 230: Manga, polpa, congelada
- nº 232: Maracujá, cru
- nº 233: Maracujá, polpa, congelada
- nº 237: Mexerica, Murcote, crua
- nº 238: Mexerica, Rio, crua
- nº 240: Nêspera, crua
- nº 241: Pequi, cru
- nº 242: Pêra, Park, crua
- nº 244: Pêssego, Aurora, cru
- nº 245: Pêssego, enlatado, em calda
- nº 246: Pinha, crua
- nº 247: Pitanga, crua
- nº 248: Pitanga, polpa, congelada
- nº 249: Romã, crua
- nº 250: Tamarindo, cru
- nº 253: Tucumã, cru
- nº 254: Umbu, cru
- nº 255: Umbu, polpa, congelada
- nº 257: Uva, Rubi, crua

</details>

<details><summary><strong>gorduras_oleos</strong> (10)</summary>

- nº 259: Azeite, de dendê
- nº 262: Manteiga, sem sal
- nº 264: Margarina, com óleo hidrogenado, sem sal (80% de lipídeos)
- nº 265: Margarina, com óleo interesterificado, com sal (65%de lipídeos)
- nº 266: Margarina, com óleo interesterificado, sem sal (65% de lipídeos)
- nº 267: Óleo, de babaçu
- nº 268: Óleo, de canola
- nº 269: Óleo, de girassol
- nº 270: Óleo, de milho
- nº 271: Óleo, de pequi

</details>

<details><summary><strong>lanches_fast_food</strong> (9)</summary>

- nº 55: Pastel, de carne, cru *(composto)*
- nº 57: Pastel, de queijo, cru *(composto)*
- nº 59: Pastel, massa, crua *(composto)*
- nº 60: Pastel, massa, frita *(composto)*
- nº 387: Croquete, de carne, cru *(composto)*
- nº 388: Croquete, de carne, frito *(composto)*
- nº 390: Empada, de frango, pré-cozida *(composto)*
- nº 440: Quibe, assado *(composto)*
- nº 441: Quibe, cru *(composto)*

</details>

<details><summary><strong>laticinios</strong> (8)</summary>

- nº 446: Bebida láctea, pêssego *(ml)*
- nº 452: Iogurte, sabor pêssego
- nº 454: Leite, de cabra *(ml)*
- nº 456: Leite, de vaca, desnatado, pó
- nº 459: Leite, de vaca, integral, pó
- nº 460: Leite, fermentado *(ml)*
- nº 465: Queijo, pasteurizado
- nº 466: Queijo, petit suisse, morango

</details>

<details><summary><strong>leguminosas</strong> (21)</summary>

- nº 559: Ervilha, em vagem
- nº 560: Ervilha, enlatada, drenada
- nº 562: Feijão, carioca, cru
- nº 564: Feijão, fradinho, cru
- nº 565: Feijão, jalo, cozido
- nº 566: Feijão, jalo, cru
- nº 568: Feijão, preto, cru
- nº 569: Feijão, rajado, cozido
- nº 570: Feijão, rajado, cru
- nº 571: Feijão, rosinha, cozido
- nº 572: Feijão, rosinha, cru
- nº 573: Feijão, roxo, cozido
- nº 574: Feijão, roxo, cru
- nº 575: Grão-de-bico, cru
- nº 576: Guandu, cru
- nº 578: Lentilha, crua
- nº 581: Soja, farinha
- nº 583: Soja, extrato solúvel, pó
- nº 584: Soja, queijo (tofu)
- nº 585: Tremoço, cru
- nº 586: Tremoço, em conserva

</details>

<details><summary><strong>molhos_condimentos</strong> (9)</summary>

- nº 158: Tomate, extrato
- nº 160: Tomate, purê
- nº 324: Caldo de carne, tablete
- nº 325: Caldo de galinha, tablete
- nº 513: Fermento em pó, químico
- nº 514: Fermento, biológico, levedura, tablete
- nº 519: Tempero a base de sal
- nº 520: Azeitona, preta, conserva
- nº 521: Azeitona, verde, conserva

</details>

<details><summary><strong>oleaginosas_sementes</strong> (9)</summary>

- nº 557: Amendoim, grão, cru
- nº 587: Amêndoa, torrada, salgada
- nº 589: Castanha-do-Brasil, crua
- nº 590: Coco, cru
- nº 592: Farinha, de mesocarpo de babaçu, crua
- nº 593: Gergelim, semente
- nº 595: Pinhão, cozido
- nº 596: Pupunha, cozida
- nº 597: Noz, crua

</details>

<details><summary><strong>ovos</strong> (4)</summary>

- nº 485: Ovo, de codorna, inteiro, cru
- nº 486: Ovo, de galinha, clara, cozida/10minutos
- nº 487: Ovo, de galinha, gema, cozida/10minutos
- nº 489: Ovo, de galinha, inteiro, cru

</details>

<details><summary><strong>paes_biscoitos</strong> (13)</summary>

- nº 10: Biscoito, doce, recheado com morango
- nº 11: Biscoito, doce, wafer, recheado de chocolate
- nº 12: Biscoito, doce, wafer, recheado de morango
- nº 14: Bolo, mistura para
- nº 15: Bolo, pronto, aipim
- nº 17: Bolo, pronto, coco
- nº 18: Bolo, pronto, milho
- nº 48: Pão, aveia, forma
- nº 49: Pão, de soja
- nº 50: Pão, glúten, forma
- nº 51: Pão, milho, forma
- nº 99: Biscoito, polvilho doce
- nº 141: Pão, de queijo, cru

</details>

<details><summary><strong>peixes_frutos_do_mar</strong> (39)</summary>

- nº 273: Abadejo, filé, congelado, assado
- nº 274: Abadejo, filé, congelado, cozido
- nº 275: Abadejo, filé, congelado, cru
- nº 278: Atum, fresco, cru
- nº 279: Bacalhau, salgado, cru
- nº 281: Cação, posta, com farinha de trigo, frita *(composto)*
- nº 282: Cação, posta, cozida
- nº 283: Cação, posta, crua
- nº 285: Camarão, Rio Grande, grande, cru
- nº 287: Caranguejo, cozido
- nº 288: Corimba, cru
- nº 289: Corimbatá, assado
- nº 290: Corimbatá, cozido
- nº 291: Corvina de água doce, crua
- nº 292: Corvina do mar, crua
- nº 293: Corvina grande, assada
- nº 294: Corvina grande, cozida
- nº 295: Dourada de água doce, fresca
- nº 296: Lambari, congelado, cru
- nº 297: Lambari, congelado, frito
- nº 298: Lambari, fresco, cru
- nº 299: Manjuba, com farinha de trigo, frita *(composto)*
- nº 300: Manjuba, frita
- nº 301: Merluza, filé, assado
- nº 302: Merluza, filé, cru
- nº 304: Pescada, branca, crua
- nº 305: Pescada, branca, frita
- nº 306: Pescada, filé, com farinha de trigo, frito *(composto)*
- nº 307: Pescada, filé, cru
- nº 309: Pescada, filé, molho escabeche *(composto)*
- nº 310: Pescadinha, crua
- nº 311: Pintado, assado
- nº 312: Pintado, cru
- nº 314: Porquinho, cru
- nº 315: Salmão, filé, com pele, fresco, grelhado
- nº 316: Salmão, sem pele, fresco, cru
- nº 318: Sardinha, assada
- nº 321: Sardinha, inteira, crua
- nº 322: Tucunaré, filé, congelado, cru

</details>

<details><summary><strong>pratos_preparados</strong> (15)</summary>

- nº 525: Acarajé *(composto)*
- nº 528: Barreado *(composto)*
- nº 530: Bolinho de arroz *(composto)*
- nº 531: Camarão à baiana *(composto)*
- nº 532: Charuto, de repolho *(composto)*
- nº 535: Cuxá, molho *(composto)*
- nº 536: Dobradinha *(composto)*
- nº 541: Frango, com açafrão *(composto)*
- nº 543: Maniçoba *(composto)*
- nº 544: Quibebe *(composto)*
- nº 548: Sarapatel *(composto)*
- nº 549: Tabule *(composto)*
- nº 550: Tacacá *(composto)*
- nº 552: Tucupi, com pimenta-de-cheiro *(composto)*
- nº 554: Vatapá *(composto)*

</details>

<details><summary><strong>tuberculos_raizes</strong> (15)</summary>

- nº 86: Batata, baroa, cozida
- nº 87: Batata, baroa, crua
- nº 89: Batata, doce, crua
- nº 92: Batata, inglesa, crua
- nº 94: Batata, inglesa, sauté
- nº 102: Cará, cozido
- nº 103: Cará, cru
- nº 121: Farinha, de mandioca, crua
- nº 123: Farinha, de puba
- nº 124: Fécula, de mandioca
- nº 126: Inhame, cru
- nº 130: Mandioca, crua
- nº 132: Mandioca, frita
- nº 136: Nhoque, batata, cozido
- nº 146: Polvilho, doce

</details>

<details><summary><strong>verduras_legumes</strong> (54)</summary>

- nº 65: Abóbora, cabotian, crua
- nº 66: Abóbora, menina brasileira, crua
- nº 67: Abóbora, moranga, crua
- nº 68: Abóbora, moranga, refogada
- nº 69: Abóbora, pescoço, crua
- nº 71: Abobrinha, italiana, crua
- nº 72: Abobrinha, italiana, refogada
- nº 73: Abobrinha, paulista, crua
- nº 74: Acelga, crua
- nº 75: Agrião, cru
- nº 76: Aipo, cru
- nº 77: Alface, americana, crua
- nº 79: Alface, lisa, crua
- nº 80: Alface, roxa, crua
- nº 81: Alfavaca, crua
- nº 83: Alho-poró, cru
- nº 84: Almeirão, cru
- nº 85: Almeirão, refogado
- nº 96: Berinjela, crua
- nº 98: Beterraba, crua
- nº 101: Brócolis, cru
- nº 104: Caruru, cru
- nº 105: Catalonha, crua
- nº 106: Catalonha, refogada
- nº 108: Cebolinha, crua
- nº 111: Chicória, crua
- nº 113: Chuchu, cru
- nº 114: Coentro, folhas desidratadas
- nº 115: Couve, manteiga, crua
- nº 117: Couve-flor, crua
- nº 119: Espinafre, Nova Zelândia, cru
- nº 120: Espinafre, Nova Zelândia, refogado
- nº 125: Feijão, broto, cru
- nº 127: Jiló, cru
- nº 128: Jurubeba, crua
- nº 133: Manjericão, cru
- nº 134: Maxixe, cru
- nº 135: Mostarda, folha, crua
- nº 137: Nabo, cru
- nº 138: Palmito, juçara, em conserva
- nº 139: Palmito, pupunha, em conserva
- nº 143: Pimentão, amarelo, cru
- nº 144: Pimentão, verde, cru
- nº 145: Pimentão, vermelho, cru
- nº 147: Quiabo, cru
- nº 148: Rabanete, cru
- nº 150: Repolho, roxo, cru
- nº 151: Repolho, roxo, refogado
- nº 153: Salsa, crua
- nº 154: Seleta de legumes, enlatada
- nº 155: Serralha, crua
- nº 156: Taioba, crua
- nº 161: Tomate, salada
- nº 162: Vagem, crua

</details>

## 5. Base do alimento e preparo (derivados do nome)

Cada alimento foi organizado como **base** + **preparo**, lendo a última parte do nome da TACO (cru, cozido, grelhado, frito, assado, refogado, à milanesa). Resultado: **502** bases, **362** linhas com preparo e **252** sem preparo no nome. Cada base tem exatamente um preparo **padrão** (o que vale quando a pessoa digita só "frango"): os alimentos curados vencem; sem curado, vale a ordem usual (carnes: grelhado, assado, cozido...; frutas: cru; demais: cozido, refogado...).

<details><summary><strong>Bases com mais de um preparo (97)</strong>: o asterisco marca o padrão</summary>

- Arroz, tipo 1: *cozido, cru
- Arroz, integral: *cozido, cru
- Pão, de queijo: *assado, cru
- Pastel, de carne: *frito, cru
- Pastel, de queijo: *frito, cru
- Quibe: *frito, assado, cru
- Feijão, carioca: *cozido, cru
- Feijão, preto: *cozido, cru
- Feijão, fradinho: *cozido, cru
- Lentilha: *cozido, cru
- Couve, manteiga: *refogado, cru
- Cenoura: cru, *cozido
- Beterraba: *cozido, cru
- Brócolis: *cozido, cru
- Couve-flor: *cozido, cru
- Chuchu: *cozido, cru
- Abobrinha, italiana: *cozido, cru, refogado
- Abóbora, cabotian: *cozido, cru
- Berinjela: *cozido, cru
- Batata, inglesa: *cozido, frito, cru
- Batata, doce: *cozido, cru
- Mandioca: *cozido, cru, frito
- Ovo, de galinha, inteiro: *cozido, frito, cru
- Carne, bovina, acém, moído: *cozido, cru
- Carne, bovina, acém, sem gordura: *cozido, cru
- Carne, bovina, contra-filé, sem gordura: *grelhado, cru
- Carne, bovina, contra-filé, com gordura: *grelhado, cru
- Carne, bovina, costela: *assado, cru
- Carne, bovina, coxão duro, sem gordura: *cozido, cru
- Carne, bovina, coxão mole, sem gordura: *cozido, cru
- Carne, bovina, cupim: *assado, cru
- Carne, bovina, fígado: *grelhado, cru
- Carne, bovina, filé mingnon, sem gordura: *grelhado, cru
- Carne, bovina, fraldinha, com gordura: *cozido, cru
- Carne, bovina, maminha: *grelhado, cru
- Carne, bovina, miolo de alcatra, sem gordura: *grelhado, cru
- Carne, bovina, patinho, sem gordura: *grelhado, cru
- Carne, bovina, picanha, com gordura: *grelhado, cru
- Carne, bovina, picanha, sem gordura: *grelhado, cru
- Carne, bovina, seca: *cozido, cru
- Carne, bovina, almôndegas: *frito, cru
- Hambúrguer, bovino: *grelhado, cru, frito
- Frango, coxa, com pele: *assado, cru
- Frango, coxa, sem pele: *cozido, cru
- Frango, sobrecoxa, sem pele: *assado, cru
- Frango, peito, sem pele: *grelhado, cozido, cru
- Frango, inteiro, sem pele: *assado, cozido, cru
- Frango, coração: *grelhado, cru
- Peru, congelado: *assado, cru
- Porco, bisteca: *grelhado, cru, frito
- Porco, costela: *assado, cru
- Porco, lombo: *assado, cru
- Porco, pernil: *assado, cru
- Toucinho: *frito, cru
- Lingüiça, frango: *frito, cru, grelhado
- Lingüiça, porco: frito, *grelhado, cru
- Salmão, sem pele, fresco: *grelhado, cru
- Merluza, filé: *frito, assado, cru
- Pescada, filé: *frito, cru
- Pintado: *grelhado, assado, cru
- Abadejo, filé, congelado: *grelhado, assado, cozido, cru
- Bacalhau, salgado: *refogado, cru
- Sardinha: *frito, assado
- Camarão, Rio Grande, grande: *cozido, cru
- Arroz, tipo 2: *cozido, cru
- Lasanha, massa fresca: *cozido, cru
- Pastel, massa: cru, *frito
- Abóbora, moranga: cru, *refogado
- Almeirão: cru, *refogado
- Batata, baroa: *cozido, cru
- Cará: *cozido, cru
- Catalonha: cru, *refogado
- Espinafre, Nova Zelândia: cru, *refogado
- Repolho, roxo: cru, *refogado
- Cação, posta: *cozido, cru
- Corimbatá: *assado, cozido
- Corvina grande: *assado, cozido
- Lambari, congelado: cru, *frito
- Pescada, branca: cru, *frito
- Carne, bovina, bucho: *cozido, cru
- Carne, bovina, capa de contra-filé, com gordura: cru, *grelhado
- Carne, bovina, capa de contra-filé, sem gordura: cru, *grelhado
- Carne, bovina, charque: *cozido, cru
- Carne, bovina, contra-filé de costela: cru, *grelhado
- Carne, bovina, flanco, sem gordura: *cozido, cru
- Carne, bovina, lagarto: *cozido, cru
- Carne, bovina, língua: *cozido, cru
- Carne, bovina, músculo, sem gordura: *cozido, cru
- Carne, bovina, paleta, sem gordura: *cozido, cru
- Carne, bovina, peito, sem gordura: *cozido, cru
- Croquete, de carne: cru, *frito
- Frango, peito, com pele: *assado, cru
- Frango, sobrecoxa, com pele: *assado, cru
- Feijão, jalo: *cozido, cru
- Feijão, rajado: *cozido, cru
- Feijão, rosinha: *cozido, cru
- Feijão, roxo: *cozido, cru

</details>

## 6. Como os dados foram conferidos (e o que NÃO foi)

- **Fonte:** planilha oficial da TACO 4ª ed. baixada do site do NEPA/UNICAMP e lida direto do arquivo.
- **Conferido:** energia de todos os itens numéricos contra uma cópia de terceiros no GitHub: **0 divergências**. Conferências pontuais no PDF oficial bateram para arroz tipo 1 (128), arroz integral (124), banana prata (98), feijoada (117) e azeite de oliva (884); os demais itens não foram conferidos no PDF.
- **NÃO foi possível** conferir todos os itens contra o PDF automaticamente: o texto extraído do PDF quebra nomes longos em duas linhas e desloca os valores, então a comparação automática não é confiável e foi descartada. Não a conte como validação.
- A cópia de terceiros tinha perdido valores (azeite e óleos como `NA`), por isso a planilha oficial é a fonte, e a cópia só serve de conferência.

