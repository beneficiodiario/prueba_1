import { describe, expect, it } from "vitest";
import { base58, createBase58check } from "@scure/base";
import { sha256 } from "@noble/hashes/sha2.js";
import { HDKey } from "@scure/bip32";
import { SECRET_WARNING, detectSecret } from "./secrets";

const XPRV_BIP32_V1 = "xprv9s21ZrQH143K3QTDL4LXw2F7HEK3wJUD2nW2nRk4stbPy6cq3jPPqjiChkVvvNKmPGJxWUtg6LnF5kejMRNNU3TGtRBeJgk33yuGBxrMPHi";
const XPUB_BIP32_V1 = "xpub661MyMwAqRbcFtXgS5sYJABqqG9YLmC4Q1Rdap9gSE8NqtwybGhePY2gZ29ESFjqJoCu1Rupje8YtGqsefD265TMg7usUDFdp6W1EGMcet8";

describe("detectSecret: bloquea material secreto", () => {
  it.each([
    ["mnemónico de 12 palabras", "abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about", "mnemonic"],
    ["mnemónico de 24 palabras", `${"abandon ".repeat(23)}art`, "mnemonic"],
    ["mnemónico numerado en líneas", "1. legal\n2. winner\n3. thank\n4. year\n5. wave\n6. sausage\n7. worth\n8. useful\n9. legal\n10. winner\n11. thank\n12. yellow", "mnemonic"],
    ["mnemónico en español con tildes", "ábaco abdomen abeja abierto abogado abono aborto abrazo abrir abuelo abuso acabar", "mnemonic"],
    ["mnemónico de 13 palabras (una de más)", `${"abandon ".repeat(12)}about`, "mnemonic"],
    ["WIF sin comprimir (5…)", "5HueCGU8rMjxEXxiPuD5BDku4MkFqeZyd4dZ1jvhTVqvbTLvyTJ", "wif"],
    ["WIF comprimido (K…)", "KwdMAjGmerYanjeui5SHS7JkmpZvVipYvB2LJGU1ZxJwYvP98617", "wif"],
    ["clave privada hex con 0x", "0x4c0883a69102937d6231471b5dbb6204fe5129617082792ae468d01a3f362318", "hex-private-key"],
    ["clave privada hex sin 0x", "4c0883a69102937d6231471b5dbb6204fe5129617082792ae468d01a3f362318", "hex-private-key"],
    ["xprv BIP-32", XPRV_BIP32_V1, "extended-private-key"],
    ["yprv", "yprvAHwhK6RbpuS3dgCYHM5jc2ZvEKd7Bi61u9FVhYMpgMSuZS613T1xxQeKTffhrHY79hZ5PsskBjcc6C2V7DrnsMsNaGDaWev3GLRQRgV7hxF", "extended-private-key"],
    ["zprv", "zprvAdG4iTXWBoARxkkzNpNh8r6Qag3irQB8PzEMkAFeTRXxHpbF9z4QgEvBRmfvqWvGp42t42nvgGpNgYSJA9iefm1yYNZKEm7z6qUWCroSQnE", "extended-private-key"],
    ["clave secreta de Solana (base58, 64 bytes)", base58.encode(new Uint8Array(64).map((_, i) => (i * 7 + 3) % 256)), "solana-secret-key"],
    ["clave secreta de Solana (array JSON)", `[${Array.from({ length: 64 }, (_, i) => (i * 13) % 256).join(",")}]`, "solana-secret-key"],
    ["semilla del XRP Ledger", "snoPBrXtMeMyMHUVTgbuqAfg1SUTb", "xrp-secret"],
    ["secreto dentro de un texto", `mi clave es ${"4c0883a69102937d6231471b5dbb6204fe5129617082792ae468d01a3f362318"} gracias`, "hex-private-key"],
  ])("%s", (_label, input, kind) => {
    const found = detectSecret(input);
    expect(found?.kind).toBe(kind);
    expect(found?.message.length).toBeGreaterThan(20);
  });

  it("detecta una xprv recién derivada", () => {
    const xprv = HDKey.fromMasterSeed(new Uint8Array(32).fill(1)).privateExtendedKey;
    expect(detectSecret(xprv)?.kind).toBe("extended-private-key");
  });

  it("el aviso es claro", () => {
    expect(SECRET_WARNING).toBe(
      "Eso parece una clave privada o frase semilla. Nunca la escribas aquí ni en ninguna web. ControlDiario solo necesita tu dirección pública.",
    );
  });
});

describe("detectSecret: intentos de colar un secreto (QA)", () => {
  const b58check = createBase58check(sha256);
  const key32 = new Uint8Array(32).map((_, i) => (i * 11 + 5) % 256);
  const wif = (version: number, compressed: boolean) =>
    b58check.encode(Uint8Array.from([version, ...key32, ...(compressed ? [0x01] : [])]));
  const hex = "4c0883a69102937d6231471b5dbb6204fe5129617082792ae468d01a3f362318";
  const words12 = [...Array(11).fill("abandon"), "about"];
  const seed = new Uint8Array(32).fill(7);

  it.each([
    ["separada por guiones", words12.join("-"), "mnemonic"],
    ["separada por comas y tabuladores", words12.join(",\t"), "mnemonic"],
    ["numerada 1) 2) sin espacio", words12.map((w, i) => `${i + 1})${w}`).join(" "), "mnemonic"],
    ["numerada 1- 2-", words12.map((w, i) => `${i + 1}-${w}`).join(" "), "mnemonic"],
    ["numerada #1 en columnas", words12.map((w, i) => `#${i + 1} ${w}`).join("   "), "mnemonic"],
    ["en mayúsculas", words12.join(" ").toUpperCase(), "mnemonic"],
    ["con espacios invisibles", words12.join("​"), "mnemonic"],
    ["con espacios de no separación", words12.join(" "), "mnemonic"],
    ["15 palabras", `${"abandon ".repeat(14)}address`, "mnemonic"],
    ["18 palabras", `${"abandon ".repeat(17)}agent`, "mnemonic"],
    ["21 palabras", `${"abandon ".repeat(20)}admit`, "mnemonic"],
    ["español en forma NFD (tildes combinadas)", "ábaco abdomen abeja abierto abogado abono aborto abrazo abrir abuelo abuso acabar".normalize("NFD"), "mnemonic"],
    ["japonés con espacio ideográfico", Array(12).fill("あいこくしん").join("　"), "mnemonic"],
    ["chino sin espacios", "的一是在不了有和人这中大", "mnemonic"],
    ["chino con espacios", "的 一 是 在 不 了 有 和 人 这 中 大", "mnemonic"],
    [
      "frase dentro de un texto largo",
      `Hola, soporte: mi frase es ${words12.join(" ")}. ¿Podéis ayudarme a recuperar los fondos? Gracias de antemano por todo vuestro trabajo.`,
      "mnemonic",
    ],
    ["hex en grupos con espacios", hex.match(/.{4}/g)!.join(" "), "hex-private-key"],
    ["hex con 0X en mayúsculas", `0X${hex.toUpperCase()}`, "hex-private-key"],
    ["hex de 64 bytes (ed25519)", hex + hex, "hex-private-key"],
    ["hex entre comillas en un JSON", `{"privateKey":"0x${hex}"}`, "hex-private-key"],
    ["WIF testnet comprimida", wif(0xef, true), "wif"],
    ["WIF Litecoin", wif(0xb0, true), "wif"],
    ["WIF Dogecoin sin comprimir", wif(0x9e, false), "wif"],
    ["tprv", HDKey.fromMasterSeed(seed, { private: 0x04358394, public: 0x043587cf }).privateExtendedKey, "extended-private-key"],
    ["clave privada extendida de otra red (versión desconocida)", HDKey.fromMasterSeed(seed, { private: 0x12345678, public: 0x12345679 }).privateExtendedKey, "extended-private-key"],
    ["array JSON de 64 bytes con saltos de línea dentro de un texto", `mi clave:\n[${Array.from({ length: 64 }, (_, i) => (i * 3) % 256).join(",\n  ")}]`, "solana-secret-key"],
    [
      "keystore JSON de Ethereum",
      '{"version":3,"id":"x","address":"008aeeda4d805471df9b2a5b0f38a0c3bcba786b","crypto":{"ciphertext":"5318b4d5bcd28de64ee5559e671353e16f075ecae9f99c7a79a38af5f869aa46","cipherparams":{"iv":"6087dab2f9fdbbfaddc31a909735c1e6"},"cipher":"aes-128-ctr","kdf":"scrypt","kdfparams":{"dklen":32,"n":262144,"p":8,"r":1,"salt":"ab0c7876052600dd703518d6fc3fe8984592145b591fc8fb5c6d43190334ba19"},"mac":"517ead924a9d0dc3124507e3393d175ce3ff7c1e96529c6c555ce9e51205e9b2"}}',
      "keystore",
    ],
  ])("%s", (_label, input, kind) => {
    expect(detectSecret(input)?.kind).toBe(kind);
  });

  it("entradas enormes no bloquean (se analizan acotadas)", () => {
    const t0 = Date.now();
    expect(detectSecret("a".repeat(2_000_000))).toBeNull();
    expect(Date.now() - t0).toBeLessThan(1500);
  });
});

describe("detectSecret: no molesta con datos públicos", () => {
  it.each([
    "1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa",
    "3J98t1WpEZ73CNmQviecrnyiWrnqRhWNLy",
    "bc1qw508d6qejxtdg4y5r3zarvary0c5xw7kv8f3t4",
    "bc1p5cyxnuxmeuwuvkwfem96lqzszd02n6xdcjrs20cac6yqjjwudpxqkedrcr",
    XPUB_BIP32_V1,
    "zpub6rFR7y4Q2AijBEqTUquhVz398htDFrtymD9xYYfG1m4wAcvPhXNfE3EfH1r1ADqtfSdVCToUG868RvUUkgDKf31mGDtKsAYz2oz2AGutZYs",
    "0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045",
    "0xd8da6bf26964af9d7eed9e03e53415d37aa96045",
    "86xCnPeV69n6t3DnyGvkKobf9FdN2H9oiVDdaMpo2MMY",
    "So11111111111111111111111111111111111111112",
    "LQTpS3VaYTjCr4s9Y1t5zbeY26zevf7Fb3",
    "DH5yaieqoZN36fDVciNyRueRGvGLR3mr7L",
    "rEb8TK3gBgk5auZkwc6sHnwrGVJH8DuaLh",
    "TNaRAoLUyYEV2uF7GUrzSjRQTU8v5ZJ5VR",
    "Mi Ledger de ahorro",
    "Ledger Nano X cuenta 1",
    "Ledger · Bitcoin",
    "Trezor Safe 3 - ahorro largo plazo 2030",
    "ltc1qg82tfwv5wqk6qy8pnmxmfp3cmrnlefrvgnd4ze",
    "ypub6Ww3ibxVfGzLrAH1PNcjyAWenMTbbAosGNB6VvmSEgytSER9azLDWCxoJwW7Ykh5xDUjbmNmCEwvD8w3gCJ79BcSgtX4K6gBjW1SYvWbcrJ",
    "  1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa\n",
    "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48",
    "vitalik.eth",
    "",
    "   ",
  ])("no marca %s", (input) => {
    expect(detectSecret(input)).toBeNull();
  });
});
