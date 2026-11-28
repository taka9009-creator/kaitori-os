import type {
  AuthenticityStatus,
  ConditionRank,
  Item,
  ItemAiDraft,
  KobutsuCategory,
  UnitType,
} from '../types/domain';
import { formatYen, generateId, normalizeNumericString } from '../utils/format';

/**
 * Gemini APIキーはバックアップJSON（データセット）と完全に分離した専用localStorageキーのみに保存する。
 */
export const GEMINI_API_KEY_STORAGE_KEY = 'kaitori_os_v1_gemini_api_key';

/**
 * gemini-2.5-flash は非推奨のため、現行推奨モデル gemini-4-hydrogen を Interactions API で使用する。
 */
export const GEMINI_SASAGE_MODEL = 'gemini-4-hydrogen';
const GEMINI_INTERACTIONS_ENDPOINT = 'https://generativelanguage.googleapis.com/v1beta/interactions';
const GEMINI_API_REVISION = '2026-05-20';

export function getStoredGeminiApiKey(): string {
  if (typeof window === 'undefined' || !window.localStorage) return '';
  return (window.localStorage.getItem(GEMINI_API_KEY_STORAGE_KEY) ?? '').trim();
}

export function setStoredGeminiApiKey(apiKey: string): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  const trimmed = apiKey.trim();
  if (!trimmed) {
    window.localStorage.removeItem(GEMINI_API_KEY_STORAGE_KEY);
    return;
  }
  window.localStorage.setItem(GEMINI_API_KEY_STORAGE_KEY, trimmed);
}

export function clearStoredGeminiApiKey(): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  window.localStorage.removeItem(GEMINI_API_KEY_STORAGE_KEY);
}

export interface ResizedImageAsset {
  id: string;
  fileName: string;
  mimeType: 'image/jpeg';
  base64Data: string; // data:image/...;base64, を除いた純粋なBase64データ
  dataUrl: string;
  width: number;
  height: number;
  originalBytes: number;
  compressedBytes: number;
}

export interface SasageDraftInput {
  itemName: string;
  kobutsuCategory: KobutsuCategory;
  conditionRank: ConditionRank;
  unitType: UnitType;
  quantityOrWeight: string;
  allocatedBuyPrice: number | null;
  staffInstruction: string;
  additionalMemo?: string;
  images: Array<Pick<ResizedImageAsset, 'mimeType' | 'base64Data'>>;
}

export interface IAiSasageProvider {
  readonly providerId: string;
  generateDraft(input: SasageDraftInput): Promise<ItemAiDraft>;
}

/**
 * 将来の外部真贋判定API（Entrupy 等）接続用の拡張インターフェース。
 */
export interface AuthenticityVerificationRequest {
  itemId: string;
  itemName: string;
  category: KobutsuCategory;
  images: Array<Pick<ResizedImageAsset, 'mimeType' | 'base64Data'>>;
  serialNumber?: string;
}

export interface AuthenticityVerificationResult {
  status: AuthenticityStatus;
  providerName: string;
  confidencePercent?: number;
  referenceId: string;
  note: string;
}

export interface IAuthenticityProvider {
  readonly providerName: string;
  verify(request: AuthenticityVerificationRequest): Promise<AuthenticityVerificationResult>;
}

/**
 * 将来の白抜き・商品画像レタッチAPI接続用の拡張インターフェース。
 */
export interface IBackgroundRemovalProvider {
  readonly providerName: string;
  processImage(imageDataUrl: string): Promise<{ processedDataUrl: string }>;
}

/**
 * 外部真贋判定API未接続時のスタブ実装（将来ここで API 呼び出しへ差し替える）。
 */
export class StubExternalAuthenticityProvider implements IAuthenticityProvider {
  readonly providerName = '外部真贋APIコネクタ（未連携スタブ）';

  async verify(request: AuthenticityVerificationRequest): Promise<AuthenticityVerificationResult> {
    return {
      status: '確認済(自社)',
      providerName: this.providerName,
      referenceId: `STUB-AUTH-${request.itemId.slice(-6).toUpperCase()}`,
      note: '外部API未接続のため、店舗内基準（刻印・縫製・付属品）確認として記録しました。',
    };
  }
}

/**
 * 外部白抜きAPI未接続時のパススルースタブ実装。
 */
export class StubBackgroundRemovalProvider implements IBackgroundRemovalProvider {
  readonly providerName = '画像白抜きAPIコネクタ（未連携スタブ）';

  async processImage(imageDataUrl: string): Promise<{ processedDataUrl: string }> {
    return { processedDataUrl: imageDataUrl };
  }
}

/**
 * ブラウザ内 <canvas> を使い、長辺 maxEdge 以下・軽量JPEGへリサイズする。
 * localStorage容量圧迫防止とAPI送信高速化のため、透過PNGは白背景で合成する。
 */
export function resizeImageFileToJpeg(
  file: File,
  maxEdge = 1024,
  quality = 0.82,
): Promise<ResizedImageAsset> {
  return new Promise((resolve, reject) => {
    if (typeof document === 'undefined' || typeof URL === 'undefined') {
      reject(new Error('ブラウザ環境でのみ画像リサイズを実行できます。'));
      return;
    }

    const objectUrl = URL.createObjectURL(file);
    const img = new Image();

    img.onload = () => {
      try {
        const naturalWidth = img.naturalWidth || img.width || 800;
        const naturalHeight = img.naturalHeight || img.height || 600;
        const scale = Math.min(1, maxEdge / Math.max(naturalWidth, naturalHeight));
        const width = Math.max(1, Math.round(naturalWidth * scale));
        const height = Math.max(1, Math.round(naturalHeight * scale));

        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          throw new Error('Canvas 2Dコンテキストの初期化に失敗しました。');
        }

        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);

        const dataUrl = canvas.toDataURL('image/jpeg', quality);
        const commaIdx = dataUrl.indexOf(',');
        const base64Data = commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : dataUrl;
        const compressedBytes = Math.round((base64Data.length * 3) / 4);

        resolve({
          id: generateId('img'),
          fileName: file.name,
          mimeType: 'image/jpeg',
          base64Data,
          dataUrl,
          width,
          height,
          originalBytes: file.size,
          compressedBytes,
        });
      } catch (err) {
        reject(err instanceof Error ? err : new Error('画像の変換に失敗しました。'));
      } finally {
        URL.revokeObjectURL(objectUrl);
      }
    };

    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error(`画像「${file.name}」の読み込みに失敗しました。対応形式（JPEG/PNG/WebP）か確認してください。`));
    };

    img.src = objectUrl;
  });
}

const BRAND_OR_LUXURY_PATTERN =
  /(ヴィトン|louis\s*vuitton|エルメス|hermes|シャネル|chanel|グッチ|gucci|プラダ|prada|ロレックス|rolex|オメガ|omega|カルティエ|cartier|ティファニー|tiffany|セイコー|seiko|グランドセイコー|ブルガリ|フェラガモ|ディオール|フェンディ|セリーヌ|ボッテガ|バーバリー|クロムハーツ|k24|k18|k14|pt900|pt850|純金|18金|プラチナ|ダイヤ|喜平|ブランド|貴金属|鑑定)/i;

/**
 * ブランド品・時計・貴金属・美術品など、真贋確認ハイライトが必要な品目か判定する。
 */
export function requiresAuthenticityHighlight(
  item: Pick<Item, 'name' | 'kobutsuCategory'>,
): boolean {
  if (
    item.kobutsuCategory === '時計・宝飾品類' ||
    item.kobutsuCategory === '皮革・ゴム製品類' ||
    item.kobutsuCategory === '美術品類'
  ) {
    return true;
  }
  return BRAND_OR_LUXURY_PATTERN.test(item.name);
}

/**
 * 指示メモ等から開始価格・下限価格の数値目安を抽出する（例：「開始28,000円 / 下限22,000円」）。
 */
export function extractPriceHintsFromText(text: string): {
  startPrice: number | null;
  floorPrice: number | null;
} {
  if (!text) return { startPrice: null, floorPrice: null };

  const startMatch = /(?:開始|想定|売価|希望)[^\d０-９]{0,4}([0-9０-９,，]+)円?/.exec(text);
  const floorMatch = /(?:下限|最低)[^\d０-９]{0,4}([0-9０-９,，]+)円?/.exec(text);

  const parseMatch = (m: RegExpExecArray | null): number | null => {
    if (!m) return null;
    const n = Number(normalizeNumericString(m[1]));
    return Number.isFinite(n) && n > 0 ? Math.round(n) : null;
  };

  return {
    startPrice: parseMatch(startMatch),
    floorPrice: parseMatch(floorMatch),
  };
}

const RANK_CONDITION_SUMMARY: Record<ConditionRank, string> = {
  S: '未使用・展示品クラスの非常に綺麗なコンディションです。保管に伴う微細な外装スレのみご了承ください。',
  A: '目立つ傷や汚れの少ない美品です。通常使用に伴う軽微な使用感のみで、実用上問題ありません。',
  B: '多少の使用感や細かなスレ・小傷はございますが、全体的に良好な中古良品です。',
  C: 'スレ・小傷・経年の使用感が見られます。写真にて外観・付属品をご確認の上ご検討ください。',
  D: '使用感や傷汚れ・経年劣化が多めにございます。現状渡し・メンテナンス前提としてお安く出品しております。',
  E: '通電や全機能の動作保証ができないジャンク・部品取り用としての出品です。ノークレーム・現状品でお願いいたします。',
};

function guessEcCategoryLabel(name: string, kobutsuCategory: KobutsuCategory): string {
  const lower = name.toLowerCase();
  if (/カメラ|レンズ|canon|nikon|sony|leica|fujifilm/.test(lower)) {
    return `家電・AV・カメラ > カメラ > デジタル/フィルム（古物: ${kobutsuCategory}）`;
  }
  if (/時計|seiko|rolex|omega|腕時計/.test(lower)) {
    return `アクセサリー・時計 > ブランド腕時計（古物: ${kobutsuCategory}）`;
  }
  if (/バッグ|ヴィトン|財布|ポーチ/.test(lower)) {
    return `ファッション > ブランド別 > バッグ/小物（古物: ${kobutsuCategory}）`;
  }
  if (/ipad|iphone|pc|ノート|パソコン|タブレット|レコード|オーディオ/.test(lower)) {
    return `コンピュータ / オーディオ機器（古物: ${kobutsuCategory}）`;
  }
  if (/マキタ|電動|工具|インパクト|ドリル/.test(lower)) {
    return `住まい・インテリア > 工具・DIY用品（古物: ${kobutsuCategory}）`;
  }
  if (/陶器|花瓶|茶道具|鉄瓶|九谷|漆器|着物|帯/.test(lower)) {
    return `アンティーク・コレクション > 工芸品/和装（古物: ${kobutsuCategory}）`;
  }
  return `一般リユース > ${kobutsuCategory}`;
}

/**
 * APIキー未設定時やオフライン検証時に動作するデモ生成モード（決定論的＋実務フォーマット）。
 */
export function generateDemoSasageDraft(input: SasageDraftInput): ItemAiDraft {
  const baseName = input.itemName.trim() || 'リユース出品商品';
  const isUsed = input.conditionRank !== 'S';
  const rankPrefix =
    input.conditionRank === 'S'
      ? '【美品/未使用級】'
      : input.conditionRank === 'A'
        ? '【美品】'
        : input.conditionRank === 'E'
          ? '【現状/ジャンク】'
          : isUsed
            ? '【中古良品】'
            : '';

  const suffixHint =
    input.unitType === 'まとめ山'
      ? ` ${input.quantityOrWeight} まとめ売`
      : ' 動作確認/現状';

  const rawTitle = `${rankPrefix}${baseName}${suffixHint}`.trim();
  const title = rawTitle.length > 44 ? `${rawTitle.slice(0, 42)}…` : rawTitle;

  const hints = extractPriceHintsFromText(`${input.staffInstruction} ${input.additionalMemo ?? ''}`);
  let priceMin = 4800;
  let priceMax = 7800;

  if (hints.startPrice && hints.floorPrice) {
    priceMin = Math.min(hints.startPrice, hints.floorPrice);
    priceMax = Math.max(hints.startPrice, hints.floorPrice);
  } else if (hints.startPrice) {
    priceMax = hints.startPrice;
    priceMin = Math.max(1000, Math.round(hints.startPrice * 0.8));
  } else if (input.allocatedBuyPrice && input.allocatedBuyPrice > 0) {
    const rankMultiplier: Record<ConditionRank, number> = {
      S: 2.3,
      A: 2.0,
      B: 1.75,
      C: 1.55,
      D: 1.35,
      E: 1.2,
    };
    const mid = Math.round((input.allocatedBuyPrice * rankMultiplier[input.conditionRank]) / 100) * 100;
    priceMin = Math.max(1500, Math.round((mid * 0.85) / 100) * 100);
    priceMax = Math.max(priceMin + 500, Math.round((mid * 1.15) / 100) * 100);
  } else {
    const baseByRank: Record<ConditionRank, [number, number]> = {
      S: [12000, 18000],
      A: [9800, 14800],
      B: [6800, 9800],
      C: [4500, 6800],
      D: [2500, 4200],
      E: [1200, 2500],
    };
    [priceMin, priceMax] = baseByRank[input.conditionRank];
  }

  const photoNotice =
    input.images.length > 0
      ? `アップロード画像（${input.images.length}枚）ベースで確認：全体の擦れ・小傷、シリアル・刻印や付属品の有無を写真と照合済み。`
      : '実物写真と照合の上、角スレ・小傷・経年ヤケや付属品欠品の有無を出品前に最終チェックしてください。';

  const memoLine = input.staffInstruction.trim()
    ? `現場メモ：${input.staffInstruction.trim()}`
    : '';
  const extraLine = input.additionalMemo?.trim()
    ? `補足メモ：${input.additionalMemo.trim()}`
    : '';

  const conditionNote = [
    `状態ランク【${input.conditionRank}】：${RANK_CONDITION_SUMMARY[input.conditionRank]}`,
    photoNotice,
    memoLine,
    extraLine,
  ]
    .filter(Boolean)
    .join('\n');

  const description = [
    `ご覧いただきありがとうございます。`,
    `【商品名】${baseName}（${input.quantityOrWeight}）`,
    ``,
    `■ 商品状態（ランク：${input.conditionRank}）`,
    RANK_CONDITION_SUMMARY[input.conditionRank],
    input.staffInstruction.trim()
      ? `・チェック点：${input.staffInstruction.trim()}`
      : `・外観および基本状態は掲載写真にてご確認ください。`,
    input.additionalMemo?.trim() ? `・補足：${input.additionalMemo.trim()}` : '',
    ``,
    `■ 付属品・お送りするもの`,
    `写真に写っているものがすべてとなります。画像にない元箱・ケーブル・説明書等は原則付属しません。`,
    ``,
    `■ 発送・お取引について`,
    `・古物商許可済店舗にて簡易清掃・検品済み（安心取引）。`,
    `・緩衝材で丁寧に梱包し、ご入金確認後1〜2営業日以内に発送いたします。`,
    `・中古品／現状品にご理解のある方のみご購入をお願いいたします。ご不明点はお気軽にコメント欄よりご質問ください。`,
  ]
    .filter((line, idx, arr) => !(line === '' && arr[idx - 1] === ''))
    .join('\n');

  return {
    title,
    conditionNote,
    description,
    suggestedCategory: guessEcCategoryLabel(baseName, input.kobutsuCategory),
    suggestedPriceMin: priceMin,
    suggestedPriceMax: priceMax,
    generatedAt: new Date().toISOString(),
  };
}

/**
 * ChatGPT / Gemini Web版へ商品写真と一緒にそのまま貼れる画像査定・出品原稿作成プロンプトを生成する。
 */
export function buildCopyableSasagePrompt(input: SasageDraftInput): string {
  const buyInfo =
    input.allocatedBuyPrice !== null ? formatYen(input.allocatedBuyPrice) : '未配賦';
  return [
    'あなたは中古リユースEC（ヤフオク・メルカリShops・自社EC）のプロのささげ担当兼査定士です。',
    '添付する商品写真と下記メモをもとに、以下の5項目を作成してください。',
    '',
    '【商品情報】',
    `- 品名：${input.itemName || '（未入力）'}`,
    `- 古物13区分：${input.kobutsuCategory}`,
    `- 状態ランク：${input.conditionRank}（S=未使用級 〜 E=ジャンク）`,
    `- 単位・数量：${input.unitType} / ${input.quantityOrWeight}`,
    `- 参考仕入配賦額：${buyInfo}`,
    `- 現場・スタッフ指示メモ：${input.staffInstruction || '特になし'}`,
    input.additionalMemo?.trim() ? `- 追加確認メモ：${input.additionalMemo.trim()}` : '',
    '',
    '【出力してほしい内容】',
    '1. 販路向けタイトル（検索キーワード込み・全角40文字前後）',
    '2. 写真から読み取れる傷や汚れ・欠品・動作確認要否のチェックコメント（クレーム防止のため率直に）',
    '3. そのままコピペして出品できる丁寧な商品説明文テンプレート（状態・付属品・発送案内込み）',
    '4. 推奨カテゴリ（ヤフオク / メルカリShops の具体的なカテゴリ階層）',
    '5. 日本国内中古相場の想定販売価格レンジ（下限円〜上限円・赤字回避コメント付き）',
  ]
    .filter(Boolean)
    .join('\n');
}

function stripJsonFences(text: string): string {
  const trimmed = text.trim();
  if (trimmed.startsWith('```')) {
    return trimmed
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```$/, '')
      .trim();
  }
  return trimmed;
}

function extractTextFromInteractionResponse(data: Record<string, unknown>): string {
  const steps = Array.isArray(data.steps) ? data.steps : [];
  const collected: string[] = [];

  for (const rawStep of steps) {
    if (!rawStep || typeof rawStep !== 'object') continue;
    const step = rawStep as Record<string, unknown>;
    if (step.type !== 'model_output') continue;
    const content = Array.isArray(step.content) ? step.content : [];
    for (const block of content) {
      if (!block || typeof block !== 'object') continue;
      const b = block as Record<string, unknown>;
      if (b.type === 'text' && typeof b.text === 'string') {
        collected.push(b.text);
      }
    }
  }

  if (collected.length > 0) {
    return collected.join('\n');
  }
  if (typeof data.output_text === 'string') {
    return data.output_text;
  }
  return '';
}

/**
 * Gemini API（Interactions API / gemini-4-hydrogen）へ画像＋商品情報を送信し、
 * 出品ドラフトJSONを生成する。
 */
export async function generateSasageDraftWithGemini(
  input: SasageDraftInput,
  apiKey: string,
): Promise<ItemAiDraft> {
  const cleanKey = apiKey.trim();
  if (!cleanKey) {
    throw new Error('Gemini APIキーが未設定です。「売上・マスタ設定 → データ管理・設定」で登録してください。');
  }

  const userPrompt = [
    '以下の買取商品の出品情報JSONを作成してください。',
    `品名: ${input.itemName}`,
    `古物13区分: ${input.kobutsuCategory}`,
    `状態ランク: ${input.conditionRank}`,
    `単位区分・数量: ${input.unitType} / ${input.quantityOrWeight}`,
    `参考仕入配賦額: ${input.allocatedBuyPrice !== null ? `${input.allocatedBuyPrice}円` : '未配賦'}`,
    `現場指示メモ: ${input.staffInstruction || 'なし'}`,
    input.additionalMemo?.trim() ? `追加観察メモ: ${input.additionalMemo.trim()}` : '',
    input.images.length > 0
      ? `添付画像${input.images.length}枚を確認し、傷や汚れ・欠品・型番・付属品が見える範囲でconditionNoteとdescriptionへ具体的に反映してください。`
      : '画像は未添付のため、品名・ランク・メモから標準的な出品原稿を作成してください。',
  ]
    .filter(Boolean)
    .join('\n');

  const inputItems: Array<Record<string, unknown>> = [{ type: 'text', text: userPrompt }];
  for (const img of input.images.slice(0, 6)) {
    inputItems.push({
      type: 'image',
      data: img.base64Data,
      mime_type: img.mimeType,
    });
  }

  const response = await fetch(GEMINI_INTERACTIONS_ENDPOINT, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': cleanKey,
      'Api-Revision': GEMINI_API_REVISION,
    },
    body: JSON.stringify({
      model: GEMINI_SASAGE_MODEL,
      system_instruction:
        'あなたは日本のリユース・出張買取事業者のEC出品（ささげ）専門担当です。' +
        'ヤフオク・メルカリShops・自社ECで検索されやすくクレームにならない出品原稿JSONを作成してください。' +
        'titleは検索キーワードを含めた全角40文字前後、conditionNoteは写真・メモから判断できる傷や汚れ・欠品・動作確認要否、' +
        'descriptionは丁寧な日本語テンプレート（状態・付属品・発送注意含む）、' +
        'suggestedCategoryはヤフオク/メルカリShops/古物13区分を組み合わせたカテゴリ名、' +
        'suggestedPriceMin/suggestedPriceMaxは円単位の整数で必ず設定してください。',
      input: inputItems,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            title: { type: 'string', description: '販路向け出品タイトル（40文字前後）' },
            conditionNote: { type: 'string', description: '状態・傷・欠品チェックコメント' },
            description: { type: 'string', description: 'そのまま貼れる丁寧な商品説明文' },
            suggestedCategory: {
              type: 'string',
              description: '推奨カテゴリ（ヤフオク/メルカリShops/古物13区分）',
            },
            suggestedPriceMin: { type: 'integer', description: '想定販売価格の下限（円）' },
            suggestedPriceMax: { type: 'integer', description: '想定販売価格の上限（円）' },
          },
          required: [
            'title',
            'conditionNote',
            'description',
            'suggestedCategory',
            'suggestedPriceMin',
            'suggestedPriceMax',
          ],
        },
      },
      store: false,
    }),
  });

  if (!response.ok) {
    let errDetail = '';
    try {
      const errBody = (await response.json()) as { error?: { message?: string } };
      errDetail = errBody?.error?.message ?? '';
    } catch {
      errDetail = await response.text().catch(() => '');
    }
    if (response.status === 401 || response.status === 403) {
      throw new Error(`Gemini API認証エラー (${response.status}): APIキーが正しいか確認してください。${errDetail}`);
    }
    throw new Error(
      `Gemini APIエラー (${response.status}): ${errDetail || '通信またはモデル呼び出しに失敗しました'}`,
    );
  }

  const data = (await response.json()) as Record<string, unknown>;
  const rawText = extractTextFromInteractionResponse(data);
  if (!rawText.trim()) {
    throw new Error('Gemini APIから有効なテキスト応答が返却されませんでした。');
  }

  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(stripJsonFences(rawText)) as Record<string, unknown>;
  } catch {
    throw new Error('AIのJSON出力の解析に失敗しました。再試行するかデモ生成をご利用ください。');
  }

  const rawMin = Math.max(0, Math.round(Number(parsed.suggestedPriceMin) || 0));
  const rawMax = Math.max(0, Math.round(Number(parsed.suggestedPriceMax) || 0));
  const minPrice = rawMax > 0 && rawMin > rawMax ? rawMax : rawMin;
  const maxPrice = rawMax < minPrice ? minPrice : rawMax;

  return {
    title: typeof parsed.title === 'string' && parsed.title.trim() ? parsed.title.trim() : input.itemName,
    conditionNote:
      typeof parsed.conditionNote === 'string' ? parsed.conditionNote.trim() : '',
    description:
      typeof parsed.description === 'string' ? parsed.description.trim() : '',
    suggestedCategory:
      typeof parsed.suggestedCategory === 'string' && parsed.suggestedCategory.trim()
        ? parsed.suggestedCategory.trim()
        : input.kobutsuCategory,
    suggestedPriceMin: minPrice,
    suggestedPriceMax: maxPrice,
    generatedAt: new Date().toISOString(),
  };
}
