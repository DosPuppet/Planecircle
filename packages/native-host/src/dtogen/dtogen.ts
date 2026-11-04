/**
 * dtogen: the C# data types of the native client, generated from the TypeScript types of the host protocol
 * (`HostIn`, `HostOut` and everything they reach: views, events, decisions, server messages). The native client never
 * hand-writes a protocol type, so an upstream change shows up as a diff of the generated file.
 *
 * Mapping:
 * - an interface or object type: a sealed record with init properties (`[JsonPropertyName]` keeps the wire name);
 *   `p?: T` is written only when set (a decision with `null` is malformed, `decisionShape.ts`); `p: T | null` is always
 *   written (`passUntilTurn: null` means something);
 * - a union of objects with a discriminator (`type`, then `kind`): an abstract record, one nested sealed record per
 *   member, an `Unknown` member that keeps the raw JSON (a newer server's value is read, not rejected), and an
 *   order-independent converter;
 * - a union of string literals: `string` (named unions also get a class of constants); numbers: `int`; `Record` and
 *   index signatures: `Dictionary<string, T>`; `Partial<T>`: `T`; tuples and other unions: `JsonElement`, unless an
 *   external C# type is given for the alias.
 *
 * Uses the TypeScript 5.9 compiler API (pinned in this package): the repository's TypeScript 7 has no stable JS API.
 */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import ts from "typescript";

export interface DtoGenOptions {
  /** File that exports the root types. */
  entry: string;
  /** Root types; every type they reach is generated too. */
  roots: string[];
  namespace: string;
  /** TS alias name → C# type used as is (hand-written in the client). */
  external?: Record<string, string>;
  /** Discriminator properties, in order of preference. */
  discriminators?: string[];
  /**
   * Numbers are `int` (counts, life, ids, milliseconds); these properties (`Type.property`, C# type name) are fractional
   * and become `double`. A missed one fails the client's strict tests on real traffic.
   */
  doubles?: string[];
  /** tsconfig whose compiler options the program uses. */
  tsconfig: string;
}

export interface DtoGenResult {
  code: string;
  /** Short hash of the generated code: the host and the client check they were built from the same types. */
  hash: string;
  warnings: string[];
  types: number;
}

const UTILITY = new Set(["Record", "Partial", "Pick", "Omit", "Required", "Readonly", "Exclude", "Extract", "NonNullable"]);
const KEYWORDS = new Set(["base", "object", "string", "event", "params", "operator", "checked", "fixed", "lock", "ref", "out"]);

interface Cs {
  cs: string;
  nullable: boolean;
}

const JSON_ELEMENT: Cs = { cs: "JsonElement", nullable: false };

export function pascal(name: string): string {
  const words = name.split(/[^A-Za-z0-9]+/).filter(Boolean);
  let out = words.map((w) => w[0]?.toUpperCase() + w.slice(1)).join("");
  if (!out) out = "Value";
  if (/^[0-9]/.test(out)) out = `_${out}`;
  return KEYWORDS.has(out.toLowerCase()) && out === out.toLowerCase() ? `@${out}` : out;
}

function docOf(checker: ts.TypeChecker, symbol: ts.Symbol | undefined, indent: string): string {
  if (!symbol) return "";
  const text = ts.displayPartsToString(symbol.getDocumentationComment(checker)).trim();
  if (!text) return "";
  const escaped = text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  return `${escaped
    .split("\n")
    .map((l, i) => `${indent}/// ${i === 0 ? "<summary>" : ""}${l.trimEnd()}`)
    .join("\n")}</summary>\n`;
}

class Generator {
  private readonly checker: ts.TypeChecker;
  /** C# name of each object or union type already met. */
  private readonly names = new Map<ts.Type, string>();
  private readonly used = new Set<string>();
  /** Generated declarations, by C# name. */
  private readonly blocks = new Map<string, string>();
  private readonly queue: (() => void)[] = [];
  /** Exported union aliases of the project, by member set (an alias is lost on `T | null`, `p?: T`). */
  private readonly unionAliases = new Map<string, string>();
  /** Named unions of string literals reached: constants classes. */
  private readonly literalAliases = new Map<string, string[]>();
  readonly warnings: string[] = [];

  constructor(
    private readonly program: ts.Program,
    private readonly opts: DtoGenOptions,
  ) {
    this.checker = program.getTypeChecker();
    this.indexUnionAliases();
  }

  private key(types: readonly ts.Type[]): string {
    return types
      .map((t) => (t as unknown as { id: number }).id)
      .sort((a, b) => a - b)
      .join(",");
  }

  private indexUnionAliases(): void {
    for (const sf of this.program.getSourceFiles()) {
      if (sf.isDeclarationFile || !sf.fileName.includes("/packages/")) continue;
      for (const st of sf.statements) {
        if (!ts.isTypeAliasDeclaration(st) || !st.modifiers?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword)) continue;
        const t = this.checker.getTypeAtLocation(st.name);
        if (t.isUnion()) this.unionAliases.set(this.key(t.types.filter((x) => !this.isNullish(x))), st.name.text);
      }
    }
  }

  private isNullish(t: ts.Type): boolean {
    return (t.flags & (ts.TypeFlags.Null | ts.TypeFlags.Undefined | ts.TypeFlags.Void)) !== 0;
  }

  private warn(message: string): void {
    if (!this.warnings.includes(message)) this.warnings.push(message);
  }

  private claim(name: string): string {
    let n = name;
    for (let i = 2; this.used.has(n); i++) n = `${name}${i}`;
    if (n !== name) this.warn(`name ${name} taken: ${n}`);
    this.used.add(n);
    return n;
  }

  root(name: string, sf: ts.SourceFile): void {
    const symbol = this.checker.getSymbolAtLocation(sf)?.exports?.get(ts.escapeLeadingUnderscores(name));
    if (!symbol) throw new Error(`${name} is not exported by ${sf.fileName}`);
    const decl = symbol.declarations?.[0];
    if (!decl) throw new Error(`${name}: no declaration`);
    this.csOf(this.checker.getDeclaredTypeOfSymbol(symbol), name);
  }

  drain(): void {
    for (let job = this.queue.shift(); job; job = this.queue.shift()) job();
  }

  csOf(t: ts.Type, hint: string): Cs {
    if (t.isUnion()) {
      const rest = t.types.filter((x) => !this.isNullish(x));
      if (rest.length < t.types.length) {
        if (rest.length === 0) return { cs: "JsonElement", nullable: true };
        const inner = rest.length === 1 ? this.csOf(rest[0] as ts.Type, hint) : this.csOfUnion(rest, t, hint);
        return { cs: inner.cs, nullable: true };
      }
    }
    // An external type, by alias (`type X = …`) or interface name.
    const named = t.aliasSymbol?.name ?? (t.flags & ts.TypeFlags.Object ? t.symbol?.name : undefined);
    const external = named ? this.opts.external?.[named] : undefined;
    if (external) return { cs: external, nullable: false };
    if (t.flags & (ts.TypeFlags.Any | ts.TypeFlags.Unknown)) return JSON_ELEMENT;
    if (t.flags & ts.TypeFlags.BooleanLike) return { cs: "bool", nullable: false };
    if (t.flags & ts.TypeFlags.StringLike) return { cs: "string", nullable: false };
    if (t.flags & ts.TypeFlags.NumberLike) return { cs: "int", nullable: false };
    if (t.isUnion()) return this.csOfUnion(t.types, t, hint);
    if (this.checker.isArrayType(t)) {
      const el = this.checker.getTypeArguments(t as ts.TypeReference)[0] as ts.Type;
      const e = this.csOf(el, `${hint}Item`);
      return { cs: `List<${e.cs}${e.nullable ? "?" : ""}>`, nullable: false };
    }
    if (this.checker.isTupleType(t)) {
      this.warn(`tuple at ${hint}: JsonElement`);
      return JSON_ELEMENT;
    }
    if (t.flags & ts.TypeFlags.Object || t.isIntersection()) return this.csOfObject(t, hint);
    this.warn(`unmapped type ${this.checker.typeToString(t)} at ${hint}: JsonElement`);
    return JSON_ELEMENT;
  }

  private csOfUnion(members: readonly ts.Type[], whole: ts.Type, hint: string): Cs {
    if (members.every((m) => m.flags & ts.TypeFlags.BooleanLike)) return { cs: "bool", nullable: false };
    if (members.every((m) => m.flags & ts.TypeFlags.StringLike)) {
      const name = whole.aliasSymbol?.name ?? this.unionAliases.get(this.key(members));
      if (name && members.every((m) => m.isStringLiteral()))
        this.literalAliases.set(name, members.map((m) => (m as ts.StringLiteralType).value).sort());
      return { cs: "string", nullable: false };
    }
    if (members.every((m) => m.flags & ts.TypeFlags.NumberLike)) return { cs: "int", nullable: false };
    const objects = members.every((m) => m.flags & ts.TypeFlags.Object || m.isIntersection());
    if (objects) {
      const known = this.names.get(whole);
      if (known) return { cs: known, nullable: false };
      for (const d of this.opts.discriminators ?? ["type", "kind"]) {
        const tags = members.map((m) => this.tagOf(m, d));
        if (tags.every((x) => x !== null) && new Set(tags).size === tags.length) {
          const aliasName = whole.aliasSymbol && !UTILITY.has(whole.aliasSymbol.name) ? whole.aliasSymbol.name : undefined;
          const name = this.claim(aliasName ?? this.unionAliases.get(this.key(members)) ?? hint);
          this.names.set(whole, name);
          this.unionNames.add(name);
          this.queue.push(() => this.emitUnion(name, d, members, tags as string[], whole));
          return { cs: name, nullable: false };
        }
      }
      this.warn(`union of objects without a discriminator at ${hint}: JsonElement`);
      return JSON_ELEMENT;
    }
    this.warn(`mixed union ${this.checker.typeToString(whole)} at ${hint}: JsonElement`);
    return JSON_ELEMENT;
  }

  private tagOf(t: ts.Type, prop: string): string | null {
    const p = this.checker.getPropertyOfType(t, prop);
    if (!p) return null;
    const pt = this.checker.getTypeOfSymbol(p);
    return pt.isStringLiteral() ? pt.value : null;
  }

  private csOfObject(t: ts.Type, hint: string): Cs {
    if (t.getCallSignatures().length > 0) {
      this.warn(`function type at ${hint}: JsonElement`);
      return JSON_ELEMENT;
    }
    const alias = t.aliasSymbol?.name;
    const args = t.aliasTypeArguments ?? [];
    if (alias === "Record" && args[1]) return this.dictionary(args[1], hint);
    if (alias === "Partial" && args[0]) {
      const inner = args[0];
      if (inner.aliasSymbol?.name === "Record" && inner.aliasTypeArguments?.[1])
        return this.dictionary(inner.aliasTypeArguments[1], hint);
      return this.csOf(inner, hint);
    }
    const props = this.checker.getPropertiesOfType(t);
    const index = this.checker.getIndexInfosOfType(t);
    if (props.length === 0 && index[0]) return this.dictionary(index[0].type, hint);
    const known = this.names.get(t);
    if (known) return { cs: known, nullable: false };
    const symbolName = t.symbol?.name;
    const own =
      alias && !UTILITY.has(alias)
        ? alias
        : symbolName && symbolName !== "__type" && symbolName !== "__object"
          ? symbolName
          : undefined;
    const name = this.claim(own ?? hint);
    this.names.set(t, name);
    this.queue.push(() => this.blocks.set(name, this.emitRecord(name, t, null, "")));
    return { cs: name, nullable: false };
  }

  private dictionary(value: ts.Type, hint: string): Cs {
    const v = this.csOf(value, `${hint}Value`);
    return { cs: `Dictionary<string, ${v.cs}${v.nullable ? "?" : ""}>`, nullable: false };
  }

  /**
   * Properties of a record (`skip`: the discriminator of a union member; `hidden`: the names of the union's nested
   * records, which a property of the same name hides with `new`).
   */
  private properties(
    owner: string,
    t: ts.Type,
    skip: ReadonlySet<string>,
    indent: string,
    hintBase: string,
    hidden: ReadonlySet<string> = new Set(),
    /** The union's base record: a property named like a nested record is renamed (it would be a duplicate member). */
    base = false,
  ): string[] {
    const out: string[] = [];
    for (const p of this.checker.getPropertiesOfType(t)) {
      if (skip.has(p.name)) continue;
      const decl = p.valueDeclaration ?? p.declarations?.[0];
      const optional = (p.flags & ts.SymbolFlags.Optional) !== 0;
      const pt = this.checker.getTypeOfSymbol(p);
      const mapped = this.csOf(pt, `${hintBase}${pascal(p.name)}`);
      if (mapped.cs === "int" && this.opts.doubles?.includes(`${owner}.${p.name}`)) mapped.cs = "double";
      const { nullable } = mapped;
      const cs = this.qualify(mapped.cs, hidden);
      let prop = pascal(p.name);
      if (prop === owner || (base && hidden.has(prop))) prop = `${prop}Value`;
      const isNullable = optional || nullable;
      const attrs = [`JsonPropertyName("${p.name}")`];
      if (optional) attrs.push("JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)");
      const type = isNullable ? `${cs}?` : cs;
      const init = isNullable ? "" : this.defaultOf(mapped.cs);
      const doc = decl ? docOf(this.checker, p, indent) : "";
      const modifier = hidden.has(prop) ? "public new" : "public";
      out.push(`${doc}${indent}[${attrs.join(", ")}]\n${indent}${modifier} ${type} ${prop} { get; init; }${init}`);
    }
    return out;
  }

  /** A top-level type named like a nested record of the union (`HostIn.Decision` vs `Decision`): fully qualified. */
  private qualify(cs: string, hidden: ReadonlySet<string>): string {
    let out = cs;
    for (const name of hidden) {
      if (this.used.has(name))
        out = out.replace(new RegExp(`(?<![.:\\w])${name}\\b`, "g"), `global::${this.opts.namespace}.${name}`);
    }
    return out;
  }

  /** Properties shared by every member of a union, with the same C# type and optionality: declared on the base. */
  private common(members: readonly ts.Type[], disc: string): ts.Symbol[] {
    const first = members[0];
    if (!first) return [];
    const sig = (m: ts.Type, name: string) => {
      const p = this.checker.getPropertyOfType(m, name);
      if (!p) return null;
      const t = this.checker.getTypeOfSymbol(p);
      return `${(p.flags & ts.SymbolFlags.Optional) !== 0}|${this.checker.typeToString(t)}`;
    };
    return this.checker
      .getPropertiesOfType(first)
      .filter((p) => p.name !== disc && members.every((m) => sig(m, p.name) !== null && sig(m, p.name) === sig(first, p.name)));
  }

  private defaultOf(cs: string): string {
    if (cs === "string") return ' = "";';
    if (cs.startsWith("List<") || cs.startsWith("Dictionary<")) return " = new();";
    if (cs === "int" || cs === "double" || cs === "bool" || cs === "JsonElement") return "";
    if (this.blocks.get(cs)?.includes("abstract record") || this.isUnionName(cs)) return " = null!;";
    return " = new();";
  }

  private readonly unionNames = new Set<string>();

  private isUnionName(cs: string): boolean {
    return this.unionNames.has(cs);
  }

  /** Interfaces of the extended TS interfaces (`ObjectView extends CardFace` → `ICardFace`), by the base's C# name. */
  private readonly interfaces = new Map<string, string>();

  /**
   * The C# interface of a TS interface that another one extends: its members, read-only. The base record and every
   * record extending it implement it (`ICardFace`: a card face, an object, a stack item).
   */
  private interfaceOf(base: ts.Type): string | null {
    const { cs } = this.csOf(base, "Base");
    if (!/^\w+$/.test(cs) || this.unionNames.has(cs)) return null;
    const name = `I${cs}`;
    if (this.interfaces.has(cs)) return name;
    this.interfaces.set(cs, name);
    const props = this.checker.getPropertiesOfType(base).map((p) => {
      const mapped = this.csOf(this.checker.getTypeOfSymbol(p), `${cs}${pascal(p.name)}`);
      const nullable = (p.flags & ts.SymbolFlags.Optional) !== 0 || mapped.nullable;
      let prop = pascal(p.name);
      if (prop === cs) prop = `${prop}Value`;
      return `    ${mapped.cs}${nullable ? "?" : ""} ${prop} { get; }`;
    });
    const doc = `/// <summary>The members of <see cref="${cs}"/>, shared by the types that extend it.</summary>\n`;
    this.blocks.set(name, `${doc}public interface ${name}\n{\n${props.join("\n")}\n}`);
    return name;
  }

  private emitRecord(name: string, t: ts.Type, skip: string | null, indent: string): string {
    const doc = docOf(this.checker, t.aliasSymbol ?? t.symbol, indent);
    const props = this.properties(name, t, new Set(skip ? [skip] : []), `${indent}    `, name);
    const decl = t.symbol?.declarations?.find(ts.isInterfaceDeclaration);
    const bases = (decl?.heritageClauses ?? [])
      .flatMap((h) => h.types)
      .map((e) => this.interfaceOf(this.checker.getTypeAtLocation(e)))
      .filter((x): x is string => x !== null);
    const implemented = bases.length ? ` : ${bases.join(", ")}` : "";
    return `${doc}${indent}public sealed record ${name}${implemented}\n${indent}{\n${props.join("\n\n")}\n${indent}}`;
  }

  /** The base records implement their own interface (once every record is emitted). */
  private implementBases(): void {
    for (const [cs, iface] of this.interfaces) {
      const block = this.blocks.get(cs);
      if (block?.includes(`public sealed record ${cs}\n`))
        this.blocks.set(cs, block.replace(`public sealed record ${cs}\n`, `public sealed record ${cs} : ${iface}\n`));
    }
  }

  private emitUnion(name: string, disc: string, members: readonly ts.Type[], tags: string[], whole: ts.Type): void {
    const discProp = pascal(disc);
    const variants: string[] = [];
    const cases: string[] = [];
    const nested = new Set<string>(["Unknown"]);
    const variantNames = tags.map((tag) => {
      let v = pascal(tag);
      if (v === name || nested.has(v)) v = `${v}${name}`;
      nested.add(v);
      return v;
    });
    // Shared members are declared once, on the base: readable without matching the member.
    const shared = new Set(this.common(members, disc).map((p) => p.name));
    const skip = new Set([disc, ...shared]);
    const first = members[0];
    const notShared = first ? this.checker.getPropertiesOfType(first).filter((p) => !shared.has(p.name)) : [];
    const baseProps = first
      ? this.properties(name, first, new Set([disc, ...notShared.map((p) => p.name)]), "    ", name, nested, true)
      : [];
    members.forEach((m, i) => {
      const tag = tags[i] as string;
      const v = variantNames[i] as string;
      const props = this.properties(v, m, skip, "        ", `${name}${v}`, nested);
      // The attributes again: an override does not inherit them (the base name would be written as "Type" too).
      const discriminator = `        [JsonPropertyName("${disc}"), JsonPropertyOrder(-1)]\n        public override string ${discProp} { get; init; } = "${tag}";`;
      const body = [discriminator, ...props].join("\n\n");
      const doc = docOf(this.checker, m.aliasSymbol ?? m.symbol, "    ");
      variants.push(`${doc}    public sealed record ${v} : ${name}\n    {\n${body}\n    }`);
      cases.push(`            "${tag}" => root.Deserialize<${name}.${v}>(options),`);
    });
    const doc = docOf(this.checker, whole.aliasSymbol, "");
    const code = `${doc}[JsonConverter(typeof(${name}Converter))]
public abstract record ${name}
{
    [JsonPropertyName("${disc}"), JsonPropertyOrder(-1)]
    public abstract string ${discProp} { get; init; }
${baseProps.length ? `\n${baseProps.join("\n\n")}\n` : ""}
${variants.join("\n\n")}

    /// <summary>A member this client does not know (a newer server): kept as read.</summary>
    public sealed record Unknown : ${name}
    {
        [JsonIgnore]
        public override string ${discProp} { get; init; } = "";

        [JsonIgnore]
        public JsonElement Raw { get; init; }
    }
}

internal sealed class ${name}Converter : JsonConverter<${name}>
{
    public override bool CanConvert(Type typeToConvert) => typeToConvert == typeof(${name});

    public override ${name}? Read(ref Utf8JsonReader reader, Type typeToConvert, JsonSerializerOptions options)
    {
        using var doc = JsonDocument.ParseValue(ref reader);
        var root = doc.RootElement;
        var tag = root.TryGetProperty("${disc}", out var t) && t.ValueKind == JsonValueKind.String ? t.GetString() : null;
        return tag switch
        {
${cases.join("\n")}
            _ => new ${name}.Unknown { ${discProp} = tag ?? "", Raw = root.Clone() },
        };
    }

    public override void Write(Utf8JsonWriter writer, ${name} value, JsonSerializerOptions options)
    {
        if (value is ${name}.Unknown unknown) unknown.Raw.WriteTo(writer);
        else JsonSerializer.Serialize(writer, value, value.GetType(), options);
    }
}`;
    this.blocks.set(name, code);
  }

  /**
   * The values of the named string unions, nested in one class (`Values.Step.Main1`): their names (Color, Lang, Step…)
   * would otherwise clash with the client's own types.
   */
  constants(): string[] {
    const classes = [...this.literalAliases.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([alias, values]) => {
        const seen = new Set<string>();
        const consts = values.map((v) => {
          let n = pascal(v);
          for (let i = 2; seen.has(n); i++) n = `${pascal(v)}${i}`;
          seen.add(n);
          return `        public const string ${n} = ${JSON.stringify(v)};`;
        });
        return `    /// <summary>Values of the TypeScript union <c>${alias}</c>.</summary>\n    public static class ${alias}\n    {\n${consts.join("\n")}\n    }`;
      });
    return [
      `/// <summary>The values of the protocol's string unions.</summary>\npublic static class Values\n{\n${classes.join("\n\n")}\n}`,
    ];
  }

  output(): string[] {
    this.implementBases();
    return [...this.blocks.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([, code]) => code);
  }

  get count(): number {
    return this.blocks.size;
  }
}

export function generate(opts: DtoGenOptions): DtoGenResult {
  const config = ts.readConfigFile(opts.tsconfig, (p) => readFileSync(p, "utf8"));
  if (config.error) throw new Error(ts.flattenDiagnosticMessageText(config.error.messageText, "\n"));
  const parsed = ts.parseJsonConfigFileContent(config.config, ts.sys, dirname(opts.tsconfig));
  const program = ts.createProgram([opts.entry], { ...parsed.options, noEmit: true, types: [] });
  const sf = program.getSourceFile(opts.entry);
  if (!sf) throw new Error(`Cannot read ${opts.entry}`);
  const gen = new Generator(program, opts);
  for (const r of opts.roots) gen.root(r, sf);
  gen.drain();
  const body = [...gen.constants(), ...gen.output()].join("\n\n");
  const hash = createHash("sha256").update(body).digest("hex").slice(0, 12);
  const code = `// <auto-generated>
// Generated by dtogen (upstream packages/native-host/src/dtogen) from the TypeScript protocol types: do not edit.
// Regenerate with: npm run native-dtogen -- --out <file>
// </auto-generated>
#nullable enable
using System.Text.Json;
using System.Text.Json.Serialization;

namespace ${opts.namespace};

/// <summary>Version of the generated protocol types.</summary>
public static class ProtocolInfo
{
    /// <summary>Hash of the generated declarations; the host sends the same in its <c>ready</c> message.</summary>
    public const string Hash = "${hash}";
}

${body}
`;
  return { code, hash, warnings: gen.warnings, types: gen.count };
}

/** Options for the native client's protocol (`HostIn`, `HostOut`). */
export function nativeOptions(root: string): DtoGenOptions {
  return {
    entry: join(root, "packages", "native-host", "src", "protocol.ts"),
    roots: ["HostIn", "HostOut", "Catalog"],
    namespace: "Planecircle.Core.Protocol",
    tsconfig: join(root, "tsconfig.base.json"),
    discriminators: ["type", "kind"],
    // Seconds and volume of the enrichment's sound cues and 3D effects.
    doubles: ["Cue.delay", "Cue.gain", "Fx3d.delay"],
    external: {
      ChoiceValue: "ChoiceValue",
      DeckEntries: "List<DeckEntry>",
      DeckEntry: "DeckEntry",
      GameRecord: "JsonElement",
    },
  };
}
