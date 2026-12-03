#!/usr/bin/env python3
"""Inventory the isolated v3.3.0 candidate without network or browser access.

Compare tracked and eligible untracked source files with the validated v3.2.3
delivery, hash the service-worker runtime and verify unchanged dependencies,
historical migrations and original visual assets. No financial dataset is read.
"""
from __future__ import annotations

import hashlib
import json
import pathlib
import re
import subprocess
from datetime import datetime, timezone

ROOT = pathlib.Path(__file__).resolve().parents[2]
BASE = "acaa49dbf5577b5555bfd51cf63306dcdb075b18"
BASE_RUNTIME = "bd8f927eede3f03df396d8d23f541fb8cd309692"
DOC = ROOT / "docs/v3.3.0/ARQUIVOS.md"
MANIFEST = ROOT / "qa/v330/release-inventory.json"
EXCLUDED_PARTS = {".git", "node_modules", "__pycache__", ".pytest_cache", ".temp"}


def sha(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def git(*args: str) -> bytes:
    return subprocess.check_output(["git", *args], cwd=ROOT)


def baseline(name: str) -> bytes | None:
    result = subprocess.run(["git", "show", BASE + ":" + name], cwd=ROOT, capture_output=True)
    return result.stdout if result.returncode == 0 else None


def eligible(name: str) -> bool:
    path = pathlib.PurePosixPath(name)
    if path.is_absolute() or ".." in path.parts or any(part in EXCLUDED_PARTS for part in path.parts):
        return False
    if path.name.startswith(".env") or re.search(
        r"(?:^|[-_.])(?:work-state|storage-state|storagestate|cookies|credentials|secrets)(?:[-_.]|$)",
        path.name, re.I,
    ):
        return False
    # Standalone PDFs, temporary QA captures and large local logs are not
    # application source. Sanitized documentation captures and original images
    # referenced by the SW remain included.
    if path.suffix.casefold() in {".zip", ".pdf", ".pyc", ".har"}:
        return False
    if (name.startswith("qa/") and path.suffix.casefold() in {".png", ".jpg", ".webp"}):
        return False
    file = ROOT / name
    if file.is_symlink():
        return False
    if file.is_file() and path.suffix.casefold() == ".log" and file.stat().st_size > 1024 * 1024:
        return False
    return True


def reason(name: str) -> str:
    exact = {
        "fuel-core.js": "Normalização, validação, unidades, datas e proveniência dos preços; precisão preservada.",
        "fuel-economy.js": "Cálculo racional de economia bruta, deslocamento e economia líquida, com arredondamento final documentado.",
        "fuel-geo.js": "Distância em linha reta, agrupamento limitado e contrato de roteamento, sem inventar desvio rodoviário.",
        "fuel-location.js": "Localização pontual cancelável e guards de lifecycle, sem iniciar jornada ou histórico GPS.",
        "fuel-client.js": "Consultas públicas limitadas e canceláveis; validação de contrato, licença e indisponibilidade.",
        "fuel-cache.js": "Cache público separado dos perfis, com limites de tamanho/quantidade e preservação da última cópia válida.",
        "fuel-refuel.js": "Preenchimento assistido mediante confirmação; não cria lançamento nem despesa automaticamente.",
        "fuel-community.js": "Consentimento opcional, payload mínimo e sessão verificada; contribuições desativadas por padrão.",
        "fuel-ui.js": "Interface mapa/lista e estados acessíveis sob feature flag; integração sem mudança de identidade visual.",
        "fuel.css": "Estilos do Radar isolados e responsivos, mantendo os estilos e a arte originais.",
        "fuel-config.js": "Configuração conservadora: Radar, fontes externas e comunidade inicialmente desativados.",
        "cloud-client.js": "Somente dois RPCs de combustível protegidos pelo contexto/sessão; preserva guards e fluxos existentes.",
        "index.html": "Registro dos módulos/estilos e navegação do Radar, ocultos com a feature flag desativada.",
        "privacidade.html": "Transparência sobre consulta pontual, catálogo público, contribuições opcionais e retenção manual de identidade privada.",
        "exclusao-dados.html": "Distingue dados financeiros, cache público e anonimização das contribuições; não promete revogação de cópias já baixadas.",
        "sw.js": "Versão da candidata e precache completo; preserva escopos, dados existentes e política de mapas.",
        "supabase/fuel.sql": "Plano de dados isolado, grants explícitos, FORCE RLS, fontes/licenças e moderação privada; sem aplicação remota.",
        "supabase/migrations/20261127081415_fuel_radar_isolated.sql": "Sexta migração incremental do Radar; não modifica as cinco migrações anteriores e não foi aplicada à produção.",
        "tools/fuel_import.py": "Importador oficial reproduzível, validado, idempotente e em lotes; saída de staging, sem importação remota automática.",
        "package.json": "Versão e comandos de teste da candidata, sem novas dependências.",
        "package-lock.json": "Somente metadados da versão raiz; árvore e integridades das dependências preservadas.",
        ".github/workflows/browser-tests.yml": "Execução das suítes preservadas e do Radar, com evidências sanitizadas da candidata.",
        ".gitignore": "Exclusão de temporários e capturas locais; não altera o runtime.",
        ".gitattributes": "Preservação dos bytes das evidências locais em logs, sem mudança do aplicativo.",
        "qa/migrations-chain-test.py": "Validação explícita da cadeia histórica e da sexta migração isolada.",
        "qa/sw-test.cjs": "Regressão do cache e do inventário offline da nova versão.",
        "qa/v323/browser-regressions.cjs": "Adaptação dos identificadores de cache/versão preservando os fluxos de regressão anteriores.",
        "qa/v330/build-audit-pdf.py": "Geração local reproduzível do PDF, fontes Unicode, bookmarks, hashes e verificação de limites de página.",
        "qa/v330/release-inventory.py": "Inventário reproduzível do diff e hashes de runtime, com controles de dependências e arquivos preservados.",
        "docs/v3.3.0/evidencias/radar-mobile.png": "Captura Chromium mobile com dados sintéticos e tiles interceptados; não comprova GPS físico nem mapa real.",
        "docs/v3.3.0/evidencias/radar-desktop.png": "Captura Chromium desktop com dados sintéticos e tiles interceptados; não representa preços, postos ou mapa reais.",
        "README.md": "Entrada para execução, documentação e restrições da candidata isolada.",
        "CHANGELOG.md": "Registro das alterações, limites e diferenças em relação à v3.2.3.",
    }
    if name in exact:
        return exact[name]
    if name.startswith("docs/v3.3.0/sql/"):
        return "Rollback SQL revisável e não destrutivo; execução remota exige autorização e homologação."
    if name.startswith("docs/v3.3.0/"):
        return "Documentação da candidata: decisões, cálculos, fontes, resultados, limitações, homologação ou rollback."
    if name.endswith((".json", ".log")) and name.startswith(("qa/", "docs/")):
        return "Evidência sanitizada ou relatório de testes; classificação distingue sintético, local, externo e pendente."
    if name.startswith(("qa/", "supabase/test")):
        return "Teste reproduzível de regressão, contrato, isolamento, concorrência ou abuso, sem dados financeiros reais."
    if name.startswith("tools/"):
        return "Ferramenta local de preparação/validação da candidata, sem ativação de serviços remotos."
    return "Arquivo de suporte da candidata; justificativa técnica deve ser conferida no diff da branch."


def runtime_paths() -> list[str]:
    source = (ROOT / "sw.js").read_text()
    match = re.search(r"const\s+ARQUIVOS\s*=\s*\[(.*?)\]\s*;", source, re.S)
    assert match, "Service-worker manifest not found"
    entries = re.findall(r"['\"]\./([^'\"]+)['\"]", match.group(1))
    names = entries + ["sw.js"]
    assert len(names) == len(set(names)), "Duplicate runtime manifest entry"
    for name in names:
        assert eligible(name) and (ROOT / name).is_file(), "Invalid/missing runtime path: " + name
    return sorted(names)


def main() -> None:
    DOC.parent.mkdir(parents=True, exist_ok=True)
    MANIFEST.parent.mkdir(parents=True, exist_ok=True)
    DOC.touch(exist_ok=True)
    MANIFEST.touch(exist_ok=True)
    candidates = set(filter(None, git("ls-files", "-z").decode().split("\0")))
    candidates.update(filter(None, git("ls-files", "--others", "--exclude-standard", "-z").decode().split("\0")))
    # Include removed baseline paths when a deletion is part of the candidate.
    candidates.update(filter(None, git("ls-tree", "-r", "--name-only", "-z", BASE).decode().split("\0")))
    changes = []
    excluded = []
    for name in sorted(candidates):
        if not eligible(name):
            excluded.append(name)
            continue
        file = ROOT / name
        old = baseline(name)
        current = file.read_bytes() if file.is_file() else None
        if current != old:
            changes.append({"path": name, "status": "removido" if current is None else "novo" if old is None else "modificado", "reason": reason(name)})
    paths = runtime_paths()
    runtime = []
    for name in paths:
        data, old = (ROOT / name).read_bytes(), baseline(name)
        runtime.append({"path": name, "sha256": sha(data), "bytes": len(data),
                        "baselineSha256": sha(old) if old is not None else None,
                        "unchangedFrom323": old == data})
    html = (ROOT / "index.html").read_text()
    for name in re.findall(r'<script\b[^>]*\bsrc=["\']([^"\']+)["\']', html):
        if not re.match(r"(?:https?:)?//", name):
            assert name.removeprefix("./") in paths, "Script absent from offline manifest: " + name
    assert json.loads((ROOT / "package.json").read_text())["version"] == "3.3.0"
    lock = json.loads((ROOT / "package-lock.json").read_text())
    old_lock = json.loads(git("show", BASE + ":package-lock.json"))
    for versioned in (lock, old_lock):
        versioned.pop("version", None)
        versioned["packages"][""].pop("version", None)
    assert lock == old_lock, "Dependency tree unexpectedly changed"
    historical = []
    for name in sorted(git("ls-tree", "-r", "--name-only", BASE, "supabase/migrations").decode().splitlines()):
        old = baseline(name)
        assert (ROOT / name).read_bytes() == old, "Historical migration changed: " + name
        historical.append({"path": name, "sha256": sha(old)})
    assert len(historical) == 5, "Baseline historical migration count changed"
    preserved_sql = ["supabase/schema.sql", "supabase/enterprise.sql"]
    for name in preserved_sql:
        assert (ROOT / name).read_bytes() == baseline(name), "Existing SQL model changed: " + name
    # The baseline's offline assets identify the original artwork/vendor/style
    # resources, without excluding those files from the manifest.
    original_assets = [item for item in runtime if item["baselineSha256"] is not None and
                       (item["path"].startswith(("assets/", "vendor/")) or item["path"].endswith((".png", ".svg", ".jpg", ".webp", ".css")))]
    assert all(item["unchangedFrom323"] for item in original_assets), "Original visual/vendor asset changed"
    result = {
        "baseCommit": BASE, "validatedRuntimeCommit": BASE_RUNTIME,
        "candidateHead": git("rev-parse", "HEAD").decode().strip(),
        "candidateBranch": git("branch", "--show-current").decode().strip(),
        "generatedAt": datetime.now(timezone.utc).isoformat(),
        "runtimeFiles": len(runtime), "runtime": runtime, "changedFiles": changes,
        "dependencyTreeUnchanged": True, "historicalMigrationsUnchanged": historical,
        "existingSqlModelsUnchanged": preserved_sql,
        "originalVisualAssetsUnchanged": [item["path"] for item in original_assets],
        "excludedPrivateOrLocalArtifactPaths": excluded,
        "networkAccessByGenerator": False, "productionMutationByGenerator": False,
        "note": "Runtime hashes exclude inventory/document outputs to avoid recursive hashes. Working-tree changes are included; commit/CI/publication status must be read from RESULTADOS.md, not inferred from this inventory.",
    }
    MANIFEST.write_text(json.dumps(result, ensure_ascii=False, indent=2) + "\n")
    rows = ["# Arquivos e justificativas — v3.3.0", "",
            "Comparação com a árvore da v3.2.3 `" + BASE + "` (runtime validado `" + BASE_RUNTIME + "`). "
            "O manifesto `qa/v330/release-inventory.json` registra SHA-256 dos " + str(len(runtime)) + " arquivos de runtime e inclui os arquivos elegíveis ainda não versionados. "
            "A quantidade é derivada do precache do service worker e de `sw.js`, sem depender do total da versão anterior.", "",
            "A árvore de dependências, as cinco migrações históricas, os dois modelos SQL existentes e os recursos visuais/vendor originais foram comparados byte a byte com a referência. "
            "Dados oficiais brutos fora do repositório, segredos, estado privado de navegador, capturas temporárias em `qa/` e outros temporários não integram este inventário. "
            "As capturas sanitizadas de interface em `docs/v3.3.0/evidencias/` integram a documentação e não são dados reais nem homologação física.", "",
            "| Arquivo | Estado | Justificativa |", "|---|---|---|"]
    rows.extend("| `" + item["path"].replace("|", "\\|") + "` | " + item["status"] + " | " + item["reason"] + " |" for item in changes)
    rows.extend(["", "A sexta migração do Radar permanece separada; nenhuma migração anterior foi reescrita. "
                 "Os scripts deste inventário não acessam rede, navegador ou banco. A lista de arquivos não autoriza publicação, migração nem importação em produção.", ""])
    DOC.write_text("\n".join(rows))
    print(json.dumps({"changedFiles": len(changes), "runtimeFiles": len(runtime),
                      "runtimePreserved": sum(item["unchangedFrom323"] for item in runtime),
                      "dependencyTreeUnchanged": True, "historicalMigrationsUnchanged": len(historical)}, ensure_ascii=False))


if __name__ == "__main__":
    main()
