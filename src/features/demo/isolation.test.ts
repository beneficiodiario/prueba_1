import { existsSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";

/**
 * La demo usa las pantallas de verdad, así que cualquiera podría empezar a llamar al servidor sin que nadie
 * se dé cuenta. Se recorre todo lo que importa su código y se mira cómo lo usa.
 */

const src = path.resolve(import.meta.dirname, "../..");
const nameOf = (file: string) => path.relative(src, file).replaceAll("\\", "/");

function resolve(from: string, specifier: string): string | null {
  const base = specifier.startsWith("@/") ? path.join(src, specifier.slice(2)) : specifier.startsWith(".") ? path.resolve(path.dirname(from), specifier) : null;
  if (!base) return null;
  const found = [`${base}.ts`, `${base}.tsx`, path.join(base, "index.ts"), path.join(base, "index.tsx"), base].find((file) => existsSync(file) && statSync(file).isFile());
  if (!found) throw new Error(`${nameOf(from)} importa ${specifier}, que no se encuentra`);
  return found;
}

interface Import {
  specifier: string;
  /** Nombres con los que entra en el fichero lo que se importa. Vacío en los `import()`. */
  names: string[];
}

interface Module {
  source: ts.SourceFile;
  /** Lo que se importa para ejecutar, sin los tipos. */
  imports: Import[];
  isServerActions: boolean;
}

function parse(file: string): Module {
  const source = ts.createSourceFile(file, readFileSync(file, "utf8"), ts.ScriptTarget.Latest, true);
  const imports: Import[] = [];
  const visit = (node: ts.Node): void => {
    if (ts.isImportDeclaration(node) && ts.isStringLiteral(node.moduleSpecifier)) {
      const clause = node.importClause;
      const bindings = clause?.namedBindings;
      const named = bindings && ts.isNamedImports(bindings) ? bindings.elements : [];
      const names = [
        ...(clause?.name ? [clause.name.text] : []),
        ...(bindings && ts.isNamespaceImport(bindings) ? [bindings.name.text] : []),
        ...named.filter((e) => !e.isTypeOnly).map((e) => e.name.text),
      ];
      const onlyTypes = clause !== undefined && (clause.phaseModifier === ts.SyntaxKind.TypeKeyword || names.length === 0);
      if (!onlyTypes) imports.push({ specifier: node.moduleSpecifier.text, names });
    } else if (ts.isExportDeclaration(node) && !node.isTypeOnly && node.moduleSpecifier && ts.isStringLiteral(node.moduleSpecifier)) {
      imports.push({ specifier: node.moduleSpecifier.text, names: [] });
    } else if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword && ts.isStringLiteral(node.arguments[0])) {
      imports.push({ specifier: node.arguments[0].text, names: [] });
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  const [first] = source.statements;
  const isServerActions = first !== undefined && ts.isExpressionStatement(first) && ts.isStringLiteral(first.expression) && first.expression.text === "use server";
  return { source, imports, isServerActions };
}

/** Lo que llega al navegador: todo lo que cuelga de la demo, sin entrar en las acciones del servidor. */
function reachable(...entries: string[]): Map<string, Module> {
  const modules = new Map<string, Module>();
  const queue = entries.map((entry) => path.join(src, entry));
  for (let file = queue.pop(); file; file = queue.pop()) {
    if (modules.has(file) || !/\.tsx?$/.test(file)) continue;
    const found = parse(file);
    modules.set(file, found);
    if (!found.isServerActions) queue.push(...found.imports.flatMap(({ specifier }) => resolve(file, specifier) ?? []));
  }
  return modules;
}

/** Usos de `name` en el fichero, fuera de la línea que lo importa. */
function usesOf(source: ts.SourceFile, name: string): ts.Identifier[] {
  const uses: ts.Identifier[] = [];
  const visit = (node: ts.Node): void => {
    if (ts.isImportDeclaration(node)) return;
    if (ts.isIdentifier(node) && node.text === name) uses.push(node);
    ts.forEachChild(node, visit);
  };
  visit(source);
  return uses;
}

/** Funciones a las que acaba llegando: como argumento o desde una constante que las reúne (`SHEETS[open]`). */
function receivers(use: ts.Identifier): string[] {
  let node: ts.Node = use;
  for (; ; node = node.parent) {
    const { parent } = node;
    if (ts.isTypeQueryNode(parent)) return [];
    if (ts.isCallExpression(parent)) return parent.arguments.some((argument) => argument === node) ? [parent.expression.getText()] : ["(llamada)"];
    if (ts.isVariableDeclaration(parent) && ts.isIdentifier(parent.name) && ts.isObjectLiteralExpression(node)) {
      const { name } = parent;
      return usesOf(use.getSourceFile(), name.text).filter((other) => other !== name).flatMap(receivers);
    }
    const passesOn = ts.isConditionalExpression(parent) || ts.isPropertyAssignment(parent) || ts.isObjectLiteralExpression(parent) || ts.isElementAccessExpression(parent);
    if (!passesOn) return [`(${ts.SyntaxKind[parent.kind]})`];
  }
}

describe("lo que carga la demo", () => {
  const modules = reachable("features/demo/demo-app.tsx", "app/demo/error.tsx");
  const all = [...modules];

  it("son las pantallas de la aplicación", () => {
    const names = all.map(([file]) => nameOf(file));
    for (const screen of ["transactions/components/movements-view.tsx", "agenda/components/agenda-view.tsx", "investments/components/portfolio-screen.tsx", "wallets/wallets-screen.tsx"]) {
      expect(names).toContain(`features/${screen}`);
    }
  });

  it("no trae código del servidor, ni el lector de tickets, ni el de extractos", () => {
    const heavy = /^(server-only|tesseract\.js|@tesseract\.js-data\/.*|@e965\/xlsx|pdfjs-dist.*)$/;
    const found = all.flatMap(([file, { imports }]) => imports.filter(({ specifier }) => heavy.test(specifier)).map(({ specifier }) => `${nameOf(file)} → ${specifier}`));
    expect(found).toEqual([]);
  });

  it("las acciones del servidor siempre pasan por quien aloja la pantalla", () => {
    // `useAction` y `useAllows` preguntan al anfitrión; `on` e `isLanguageAction` son el registro de la demo.
    const loose: string[] = [];
    let used = 0;
    for (const [file, { source, imports }] of all) {
      const isRegistry = nameOf(file) === "features/demo/actions.ts";
      const actions = imports.filter(({ specifier }) => modules.get(resolve(file, specifier) ?? "")?.isServerActions).flatMap(({ names }) => names);
      for (const name of actions) {
        for (const use of usesOf(source, name)) {
          used++;
          const allowed = isRegistry ? ["on", "(BinaryExpression)"] : ["useAction", "allows"];
          const to = receivers(use);
          if (to.length > 0 && to.every((name) => allowed.includes(name))) continue;
          loose.push(`${nameOf(file)}:${source.getLineAndCharacterOfPosition(use.getStart()).line + 1} ${name}`);
        }
      }
    }
    expect(used).toBeGreaterThan(50);
    expect(loose).toEqual([]);
  });

  it("nadie más habla con la red, y las lecturas también pasan por el anfitrión", () => {
    const network = /^(fetch|XMLHttpRequest|WebSocket|EventSource|sendBeacon)$/;
    const found = new Set<string>();
    const direct: string[] = [];
    for (const [file, { source }] of all) {
      const visit = (node: ts.Node): void => {
        if (ts.isIdentifier(node) && network.test(node.text)) found.add(nameOf(file));
        if (ts.isCallExpression(node) && node.expression.getText() === "useSWR" && !/^useReader\(/.test(node.arguments[1]?.getText() ?? "")) direct.push(nameOf(file));
        ts.forEachChild(node, visit);
      };
      visit(source);
    }
    expect([...found].sort()).toEqual(["features/investments/components/data.ts", "features/wallets/client-api.ts", "lib/download.ts"]);
    const downloads = all.flatMap(([file, { source, imports }]) =>
      imports.some(({ names }) => names.includes("downloadFile")) ? usesOf(source, "downloadFile").flatMap(receivers).map((to) => `${nameOf(file)} → ${to}`) : [],
    );
    expect(downloads).toEqual(["features/transactions/components/movements-view.tsx → useDownload"]);
    // Esta usa `useWalletsApi`, que ya le pregunta.
    expect(direct).toEqual(["features/wallets/wallets-screen.tsx"]);
  });

  it("y los enlaces y el historial son los del anfitrión, no los de Next", () => {
    const own = ["components/host/link.tsx", "components/host/navigation.ts", "components/marketing/referral-link.tsx", "features/demo/demo-app.tsx"];
    const found = all.filter(([, { imports }]) => imports.some(({ specifier }) => specifier === "next/link" || specifier === "next/navigation")).map(([file]) => nameOf(file));
    expect(found.filter((name) => !own.includes(name))).toEqual([]);
  });
});
