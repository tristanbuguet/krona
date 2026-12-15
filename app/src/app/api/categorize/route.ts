import { NextRequest, NextResponse } from "next/server";
import { LearningRuleMap } from "@/lib/types";
import { resolveCategoryKey } from "@/lib/categories";
import { categorizeLocally } from "@/lib/categorization";
import { AiOrphanItem, enrichOrphansWithGemini } from "@/lib/bankPipeline";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// Fallback local systématique basé sur le dictionnaire de mots-clés, MCC et les règles apprises
function localFallbackCategorize(
  items: AiOrphanItem[],
  learningRules: LearningRuleMap = {}
): Array<{ id: string; category: string }> {
  return items.map((item) => {
    const res = categorizeLocally({
      label: item.label,
      rawLabel: item.rawLabel || item.label,
      amount: typeof item.amount === "number" ? item.amount : 0,
      mcc: item.mcc,
      cache: learningRules,
    });
    const cat =
      typeof item.amount === "number" && item.amount < 0 && resolveCategoryKey(res.category) === "revenus"
        ? "Autre"
        : res.category || "Autre";
    return {
      id: item.id,
      category: cat,
    };
  });
}

function normalizeOptionalString(val: unknown): string | undefined {
  if (typeof val !== "string") return undefined;
  const trimmed = val.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

export async function POST(req: NextRequest) {
  const items: AiOrphanItem[] = [];
  let rawRules: LearningRuleMap = {};

  try {
    const body = (await req.json()) as Record<string, unknown>;

    // Extraction et typage strict des règles d'apprentissage utilisateur
    rawRules =
      body.learningRules && typeof body.learningRules === "object"
        ? (body.learningRules as LearningRuleMap)
        : body.merchantKnowledge && typeof body.merchantKnowledge === "object"
          ? (body.merchantKnowledge as LearningRuleMap)
          : {};

    // Support de la payload compacte [{ id, label, rawLabel, amount, mcc, counterpartyName }]
    if (body.items && Array.isArray(body.items)) {
      body.items.forEach((it: unknown) => {
        if (it && typeof it === "object" && "id" in it && "label" in it) {
          const itemObj = it as {
            id: unknown;
            label: unknown;
            rawLabel?: unknown;
            amount?: unknown;
            mcc?: unknown;
            counterpartyName?: unknown;
          };
          items.push({
            id: String(itemObj.id),
            label: String(itemObj.label).trim(),
            rawLabel: normalizeOptionalString(itemObj.rawLabel),
            amount: typeof itemObj.amount === "number" ? itemObj.amount : undefined,
            mcc: normalizeOptionalString(itemObj.mcc),
            counterpartyName: normalizeOptionalString(itemObj.counterpartyName),
          });
        }
      });
    } else if (body.transactions && Array.isArray(body.transactions)) {
      body.transactions.forEach((tx: unknown, idx: number) => {
        if (typeof tx === "string") {
          items.push({ id: `legacy_${idx}`, label: tx.trim() });
        } else if (tx && typeof tx === "object" && "label" in tx) {
          const txObj = tx as {
            id?: unknown;
            label: unknown;
            rawLabel?: unknown;
            amount?: unknown;
            mcc?: unknown;
            counterpartyName?: unknown;
          };
          items.push({
            id: String(txObj.id || `legacy_${idx}`),
            label: String(txObj.label).trim(),
            rawLabel: normalizeOptionalString(txObj.rawLabel),
            amount: typeof txObj.amount === "number" ? txObj.amount : undefined,
            mcc: normalizeOptionalString(txObj.mcc),
            counterpartyName: normalizeOptionalString(txObj.counterpartyName),
          });
        }
      });
    }

    if (items.length === 0) {
      return NextResponse.json({ results: [], mapping: [], fallback: false }, { status: 200 });
    }

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      console.error("[AI Categorization Error] GEMINI_API_KEY absente. Activation du fallback local par mots-clés.");
      const fallbackResults = localFallbackCategorize(items, rawRules);
      return NextResponse.json({ results: fallbackResults, mapping: fallbackResults, fallback: true }, { status: 200 });
    }

    console.log(`[AI Categorization] Transactions reçues pour catégorisation : ${items.length}`);
    const resolvedMap = await enrichOrphansWithGemini(items, rawRules);

    const finalResults: Array<{ id: string; category: string }> = items.map((item) => {
      const aiCat = resolvedMap.get(item.id);
      if (aiCat && aiCat !== "Autre") {
        if (typeof item.amount === "number" && item.amount < 0 && resolveCategoryKey(aiCat) === "revenus") {
          return { id: item.id, category: "Autre" };
        }
        return { id: item.id, category: aiCat };
      }
      const local = categorizeLocally({
        label: item.label,
        rawLabel: item.rawLabel || item.label,
        amount: typeof item.amount === "number" ? item.amount : 0,
        mcc: item.mcc,
        cache: rawRules,
      });
      const cat =
        typeof item.amount === "number" && item.amount < 0 && resolveCategoryKey(local.category) === "revenus"
          ? "Autre"
          : local.category || "Autre";
      return {
        id: item.id,
        category: cat,
      };
    });

    return NextResponse.json(
      {
        results: finalResults,
        mapping: finalResults,
        fallback: false,
      },
      { status: 200 }
    );
  } catch (error: unknown) {
    const msg = error instanceof Error ? error.message : String(error);
    console.error("[AI Categorization Error]", msg);
    const fallbackResults = items.length > 0 ? localFallbackCategorize(items, rawRules) : [];
    return NextResponse.json({ results: fallbackResults, mapping: fallbackResults, fallback: true }, { status: 200 });
  }
}
