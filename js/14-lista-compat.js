// ===== 14. LISTA SUGERIDA DE COMPATIBILIDAD (covers y protectores) =====
// Reunida en diciembre de 2026 de listas de fabricantes y mayoristas de cristales y de tiendas que venden un mismo cover para varios modelos.
// Entra a la app como "Sin verificar": hay que probarla con el producto en la mano.
// Cada renglon: [modelos, cuantas fuentes lo dicen (2 = dos o mas), nota]
// Si un modelo no dice 4G ni 5G es porque aplica a los dos. Para ampliar la lista, agrega renglones: los que ya estan no se repiten.
const COMPAT_SUGERIDA = {
  Protector: [
    // iPhone
    ["iPhone 7, iPhone 8, iPhone SE 2020, iPhone SE 2022", 2], ["iPhone 7 Plus, iPhone 8 Plus", 2], ["iPhone X, iPhone XS, iPhone 11 Pro", 2], ["iPhone XR, iPhone 11", 2],
    ["iPhone XS Max, iPhone 11 Pro Max", 2], ["iPhone 12, iPhone 12 Pro", 2], ["iPhone 13, iPhone 13 Pro, iPhone 14, iPhone 16e, iPhone 17e", 2], ["iPhone 13 Pro Max, iPhone 14 Plus", 2],
    ["iPhone 15, iPhone 16", 2], ["iPhone 15 Plus, iPhone 16 Plus", 2], ["iPhone 16 Pro, iPhone 17", 2],
    // Samsung
    ["Samsung A02s, Samsung A03, Samsung A03s, Samsung A04s, Samsung A04e, Samsung A13 5G", 2], ["Samsung A05, Samsung A06", 2], ["Samsung A06, Samsung A07", 1], ["Samsung A05s, Samsung M14 4G", 2],
    ["Samsung A10, Samsung A10s, Samsung M10, Samsung M01s", 2], ["Samsung A11, Samsung M11", 2], ["Samsung A13 4G, Samsung M13, Samsung F13", 2], ["Samsung A14 4G, Samsung A14 5G", 2],
    ["Samsung A15, Samsung M15, Samsung F15", 2], ["Samsung A24, Samsung A25, Samsung M34, Samsung F34", 2], ["Samsung A15, Samsung A24, Samsung A25", 1], ["Samsung A16, Samsung A26", 2], ["Samsung A16, Samsung A17", 1],
    ["Samsung A20, Samsung A30, Samsung A30s, Samsung A50, Samsung A50s, Samsung M21, Samsung M30, Samsung M30s, Samsung M31", 2], ["Samsung A23, Samsung M23, Samsung F23, Samsung M33", 2],
    ["Samsung A22 4G, Samsung A31, Samsung A32 4G, Samsung A33, Samsung M22, Samsung M32 4G", 2], ["Samsung A35, Samsung A55, Samsung M35", 2],
    ["Samsung A36, Samsung A37, Samsung A56, Samsung A57, Samsung M56, Samsung S24 FE, Samsung S25 FE", 2], ["Samsung A52, Samsung A52s", 2], ["Samsung A54, Samsung S23 FE", 1],
    ["Samsung A71, Samsung M51, Samsung M62, Samsung F62", 2], ["Samsung M52, Samsung M53, Samsung M54, Samsung F54", 2], ["Samsung M55, Samsung M55s, Samsung F55, Samsung C55", 2], ["Samsung J4 Plus, Samsung J6 Plus", 2],
    ["Samsung S22, Samsung S23", 1], ["Samsung S22 Plus, Samsung S23 Plus", 1], ["Samsung S24, Samsung S25", 1], ["Samsung S24 Plus, Samsung S25 Plus", 1],
    // Xiaomi, Redmi y Poco
    ["Redmi A1, Redmi A1+, Redmi A2, Redmi A2+, Poco C50", 2], ["Redmi A3, Redmi A3x, Poco C61", 2], ["Redmi 12C, Redmi A3", 1], ["Redmi A5, Poco C71", 1, "Hay una version europea del Redmi A5 con otro tamaño."],
    ["Redmi 9, Redmi 9 Prime, Poco M2", 2], ["Redmi 9A, Redmi 9C, Redmi 9i, Redmi 10A", 1], ["Redmi 9T, Redmi 9 Power, Poco M3", 2], ["Redmi 10, Redmi 10 Prime", 2],
    ["Redmi 10C, Redmi 12C, Poco C40, Poco C55", 2], ["Redmi 10 5G, Redmi 11 Prime, Redmi Note 11E, Poco M4 5G, Poco M5", 2], ["Redmi 12, Redmi 13, Poco M6 4G, Poco M6 Pro 5G, Poco M6 Plus", 2],
    ["Redmi 13C, Poco C65, Poco M6 5G", 2], ["Redmi 14C, Redmi A3 Pro, Redmi A4, Poco C75, Poco M7 5G", 2], ["Redmi 15, Poco M7 Plus", 1, "La version europea tiene otro tamaño."], ["Redmi 15C, Poco C85", 1, "La version europea tiene otro tamaño."],
    ["Redmi Note 9, Redmi Note 9T", 2], ["Redmi Note 9S, Redmi Note 9 Pro, Redmi Note 9 Pro Max", 2], ["Poco X3, Poco X3 Pro, Poco M2 Pro", 2],
    ["Redmi Note 10 4G, Redmi Note 10S, Redmi Note 11 4G, Redmi Note 11S 4G, Redmi Note 12S, Poco M5s, Poco M4 Pro 4G", 2], ["Redmi Note 10 5G, Redmi Note 10T", 2], ["Redmi Note 10 Pro, Redmi Note 10 Pro Max, Redmi Note 11 Pro, Redmi Note 11 Pro+, Poco X4 Pro", 2],
    ["Redmi Note 11S 5G, Redmi Note 11T 5G, Poco M4 Pro 5G", 2], ["Redmi Note 12 4G, Redmi Note 12 5G", 1], ["Redmi Note 12 Pro 5G, Redmi Note 12 Pro+", 2], ["Redmi Note 12 Pro 5G, Poco X5 Pro", 1],
    ["Redmi Note 13 4G, Redmi Note 14 4G, Redmi Note 14 5G", 2], ["Redmi Note 14 5G, Poco M7 Pro", 1], ["Redmi Note 13 5G, Redmi Note 12 Turbo", 2], ["Redmi Note 13 5G, Poco F5", 1],
    // Motorola
    ["Moto G04, Moto G04s, Moto G24, Moto G24 Power, Moto E14", 2], ["Moto G05, Moto G15, Moto G15 Power, Moto E15", 2], ["Moto G06, Moto G06 Power", 1], ["Moto G9 Play, Moto E7 Plus", 1], ["Moto G10, Moto G20, Moto G30", 1],
    ["Moto G13, Moto G14, Moto G23, Moto G53, Moto G54, Moto G73", 2], ["Moto G14, Moto G32, Moto G54, Moto G55, Moto G62, Moto G64, Moto G73", 2], ["Moto G22, Moto E32, Moto E32s", 2], ["Moto E13, Moto E22", 1],
    ["Moto G31, Moto G41, Moto G71", 2], ["Moto G52, Moto G82, Moto G71s", 2], ["Moto G60, Moto G60s, Moto G51, Moto G40 Fusion", 2], ["Moto G57 Power, Moto G67 Power", 2], ["Moto G86, Moto G86 Power", 2],
    ["Moto G75, Moto G 2025, Moto G Power 2025", 1],
    // Tecno e Infinix
    ["Infinix Smart 8, Infinix Hot 40i, Tecno Spark 20, Tecno Spark 20C, Tecno Spark Go 2024, Tecno Pop 8", 1], ["Infinix Smart 9, Infinix Hot 50i, Tecno Spark Go 1, Tecno Spark Go 1s, Tecno Spark 30C, Tecno Pop 9", 2],
    ["Infinix Smart 10, Infinix Hot 60i, Tecno Spark 40, Tecno Spark 40C, Tecno Spark Go 2, Tecno Pop 10", 1],
    ["Infinix Hot 30 5G, Infinix Hot 40, Infinix Hot 40 Pro, Infinix Note 30 5G, Infinix Note 40X", 2], ["Tecno Spark 10 Pro, Tecno Spark 20 Pro, Tecno Pova 5, Tecno Pova 5 Pro", 2], ["Infinix Hot 40 Pro, Tecno Spark 20 Pro", 1],
    ["Infinix Smart 6, Infinix Smart 6 HD, Infinix Smart 7 HD, Infinix Hot 11, Infinix Hot 20i, Infinix Hot 30i", 1], ["Tecno Spark Go 2023, Tecno Spark 8C, Tecno Spark 10, Tecno Spark 10C, Tecno Pop 7, Tecno Pop 7 Pro", 1],
    ["Tecno Camon 30, Tecno Pova 6, Tecno Pova 6 Pro", 2], ["Infinix Note 40, Tecno Camon 30, Tecno Pova 6", 1], ["Tecno Camon 18, Tecno Camon 18P, Tecno Camon 19 Neo", 2],
  ],
  Cover: [
    // iPhone
    ["iPhone 7, iPhone 8, iPhone SE 2020, iPhone SE 2022", 2], ["iPhone 7 Plus, iPhone 8 Plus", 1], ["iPhone X, iPhone XS", 1], ["iPhone 12, iPhone 12 Pro", 2, "Revisa el hueco de la camara."],
    ["iPhone 13, iPhone 14", 1, "El del 13 suele entrar en el 14. Al reves puede quedar flojo."], ["iPhone 16e, iPhone 17e", 2],
    // Samsung
    ["Samsung A04s, Samsung A13 5G", 2], ["Samsung A12, Samsung M12", 2], ["Samsung A16, Samsung A17", 2], ["Samsung A30s, Samsung A50, Samsung A50s", 2], ["Samsung A52, Samsung A52s", 2],
    // Xiaomi, Redmi y Poco
    ["Redmi A1, Redmi A2", 2], ["Redmi A1+, Redmi A2+, Poco C50, Poco C51", 2], ["Redmi A3, Redmi A3x, Poco C61", 2], ["Redmi A5, Poco C71", 2], ["Redmi 9, Redmi 9 Prime, Poco M2", 2], ["Redmi 9A, Redmi 9i", 2],
    ["Redmi 9C, Redmi 10A, Poco C31", 2], ["Redmi 9T, Redmi 9 Power, Poco M3", 2], ["Redmi 10C, Poco C40", 2], ["Redmi 12C, Poco C55", 2], ["Redmi 12, Poco M6 Pro 5G", 2], ["Redmi 13 4G, Poco M6 4G", 2], ["Redmi 13C, Poco C65", 2],
    ["Redmi 14C, Redmi A4, Poco C75", 2], ["Redmi 15C, Poco C85", 2], ["Redmi Note 10 4G, Redmi Note 10S, Poco M5s", 2], ["Redmi Note 10 5G, Poco M3 Pro", 1], ["Redmi Note 11 4G, Redmi Note 11S 4G", 1],
    ["Redmi Note 13 Pro 4G, Poco M6 Pro 4G", 2], ["Redmi Note 13 Pro 5G, Poco X6", 2],
    // Motorola
    ["Moto G04, Moto G04s, Moto G24, Moto E14", 2], ["Moto G24, Moto G24 Power", 2, "Algunas tiendas venden aparte el del G24 Power."], ["Moto G05, Moto E15", 2], ["Moto G15, Moto G15 Power", 1], ["Moto G13, Moto G23", 1], ["Moto G22, Moto E32, Moto E32s", 1],
    // Tecno e Infinix
    ["Infinix Smart 8, Infinix Hot 40i, Tecno Spark 20, Tecno Spark 20C, Tecno Spark Go 2024, Tecno Pop 8", 2, "En el Hot 40i revisa el hueco del flash."], ["Infinix Hot 40 Pro, Tecno Spark 20 Pro", 2, "Hay clientes que dicen que en el Spark 20 Pro queda grande."],
    ["Tecno Spark Go 1, Tecno Pop 9", 2], ["Infinix Smart 10, Tecno Spark Go 2, Tecno Pop 10", 1],
  ],
};
