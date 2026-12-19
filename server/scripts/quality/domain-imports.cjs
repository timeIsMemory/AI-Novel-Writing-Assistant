const path = require("node:path").posix;
const ts = require("typescript-legacy");

// Existing direct dependencies only. Retire each pair when that importer is migrated.
const legacyEdges = new Set([
  "modules/planning/outline/domain/outlineEditOperations.ts -> middleware/errorHandler",
  "modules/planning/outline/openBook/domain/assets.ts -> services/novel/volume/volumeWorkspaceDocument",
  "modules/planning/outline/openBook/domain/errors.ts -> middleware/errorHandler",
  "modules/planning/outline/openBook/domain/mapping.ts -> services/novel/volume/volumeGenerationSchemas",
  "modules/planning/outline/openBook/domain/protection.ts -> modules/planning/outline/openBook/application/OutlinePlanningContext",
  "services/novel/chapterEditor/domain/chapterProvenance.ts -> services/novel/runtime/artifactSync/ChapterArtifactContentVersion",
  "services/novel/chapterEditor/domain/chapterProvenance.ts -> services/novel/chapterEditor/synchronization/ManualChapterSyncStore",
  "services/novel/chapterEditor/domain/manualChapterArtifacts.ts -> services/novel/novelCoreShared",
  "services/novel/state/domain/StateProposalPolicy.ts -> services/novel/runtime/artifactSync/contracts",
  "services/novel/state/domain/StateProposalPolicy.ts -> services/novel/characterResource/CharacterResourceValidationService",
  "services/novel/state/domain/StateProposalPolicy.ts -> services/novel/state/stateProposalSourceQuality",
]);

function inspectDomainImports(source, filename, used = new Set()) {
  const file = filename.replaceAll("\\", "/");
  const parts = file.split("/");
  const index = parts.lastIndexOf("domain");
  if (index < 0 || file.endsWith(".d.ts")) return [];
  const local = parts.slice(0, index + 1).join("/") + "/";
  const errors = [];

  function check(name) {
    const relative = name?.startsWith("./") || name?.startsWith("../");
    const alias = name?.startsWith("@/");
    let target = name;
    if (relative) target = path.join(path.dirname(file), name);
    if (alias) target = path.normalize(name.slice(2));
    if ((relative || alias) && target.startsWith(local)) return;
    if (name === "zod" || name === "node:crypto" || /^@ai-novel\/shared\/types\/[\w/-]+$/.test(name)) return;
    const edge = file + " -> " + (target ?? "动态模块名");
    if ((relative || alias) && legacyEdges.has(edge)) {
      used.add(edge);
      return;
    }
    errors.push(edge + "：领域层禁止直接加载外部实现，请通过应用层端口注入或使用纯类型契约");
  }

  // Inspect emitted JavaScript: type-only edges disappear; imports and re-exports become require calls.
  const js = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const tree = ts.createSourceFile(file, js, ts.ScriptTarget.ES2022, false, ts.ScriptKind.JS);
  function visit(node) {
    if (ts.isCallExpression(node) && (node.expression.kind === ts.SyntaxKind.ImportKeyword
      || (ts.isIdentifier(node.expression) && node.expression.text === "require"))) {
      const arg = node.arguments[0];
      check(arg && ts.isStringLiteralLike(arg) ? arg.text : undefined);
    }
    ts.forEachChild(node, visit);
  }
  visit(tree);
  return errors;
}

function staleEdges(used) {
  return [...legacyEdges].filter(edge => !used.has(edge)).map(edge => "请移除已失效的领域依赖例外：" + edge);
}

module.exports = { inspectDomainImports, staleEdges };
