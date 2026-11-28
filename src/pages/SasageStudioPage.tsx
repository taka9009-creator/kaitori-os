import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  ClipboardCopy,
  Copy,
  Download,
  FileText,
  ImagePlus,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Timer,
  Trash2,
  Truck,
  Wand2,
} from 'lucide-react';
import { useAppData } from '../context/AppDataContext';
import {
  AUTHENTICITY_STATUSES,
  SHIPPING_SIZE_KEYS,
  type AuthenticityStatus,
  type Item,
  type ItemAiDraft,
  type ShippingSizeKey,
} from '../types/domain';
import {
  calculateSasageProfitability,
  calculateStagnation,
  getShippingRateForSize,
} from '../utils/calculations';
import { buildEcGbpListingCsv, downloadCsvFile } from '../utils/csvExport';
import {
  formatDateJP,
  formatSignedYen,
  formatYen,
  parseDecimalInput,
  parseMoneyInput,
  todayISO,
} from '../utils/format';
import {
  buildCopyableSasagePrompt,
  extractPriceHintsFromText,
  generateDemoSasageDraft,
  generateSasageDraftWithGemini,
  getStoredGeminiApiKey,
  requiresAuthenticityHighlight,
  resizeImageFileToJpeg,
  StubExternalAuthenticityProvider,
  type ResizedImageAsset,
} from '../services/aiService';
import { CurrencyInput } from '../components/common/CurrencyInput';
import { EmptyState } from '../components/common/EmptyState';
import { StagnationBadge, TargetChannelBadge } from '../components/common/StatusBadge';
import { ItemFormModal } from '../components/modals/ItemFormModal';

interface SasageStudioPageProps {
  initialItemId?: string | null;
  onConsumeInitialItemId?: () => void;
  onOpenDealDetail: (dealId: string) => void;
}

type QueueFilter = 'QUEUE' | 'LISTED' | 'ALL_UNSOLD';

const SASAGE_FEE_CHANNELS = [
  { id: 'ヤフオク', label: 'ヤフオク (10%)', feeRate: 10 },
  { id: 'メルカリShops', label: 'メルカリShops (10%)', feeRate: 10 },
  { id: '自社EC・地域直販', label: '自社EC・直販 (4%)', feeRate: 4 },
  { id: 'Amazon', label: 'Amazon (10%)', feeRate: 10 },
  { id: 'eBay', label: 'eBay (13%)', feeRate: 13 },
  { id: '古物市場', label: '古物市場 (10%)', feeRate: 10 },
  { id: '手動', label: '手動入力', feeRate: null },
] as const;

async function copyTextToClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fallback below
  }
  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.focus();
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

function formatTimerClock(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function SasageStudioPage({
  initialItemId = null,
  onConsumeInitialItemId,
  onOpenDealDetail,
}: SasageStudioPageProps) {
  const { customers, deals, items, settings, saveItem, notify } = useAppData();

  const [queueFilter, setQueueFilter] = useState<QueueFilter>('QUEUE');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedItemId, setSelectedItemId] = useState<string | null>(initialItemId);
  const [itemModalOpen, setItemModalOpen] = useState(false);

  // 作業ストップウォッチ & 担当者
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [timerRunning, setTimerRunning] = useState(true);
  const [manualPrepMinutes, setManualPrepMinutes] = useState<number | null>(null);
  const [assignee, setAssignee] = useState<string>(settings.assignees[0] ?? '自分');

  // 画像アップロード（ブラウザ内Canvasリサイズ済み）
  const [images, setImages] = useState<ResizedImageAsset[]>([]);
  const [imageProcessing, setImageProcessing] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);

  // AIドラフト編集ステート
  const [additionalMemo, setAdditionalMemo] = useState('');
  const [draftTitle, setDraftTitle] = useState('');
  const [draftCategory, setDraftCategory] = useState('');
  const [draftConditionNote, setDraftConditionNote] = useState('');
  const [draftDescription, setDraftDescription] = useState('');
  const [draftPriceMin, setDraftPriceMin] = useState(0);
  const [draftPriceMax, setDraftPriceMax] = useState(0);
  const [draftGeneratedAt, setDraftGeneratedAt] = useState('');
  const [authenticityStatus, setAuthenticityStatus] = useState<AuthenticityStatus>('不要');
  const [aiGenerating, setAiGenerating] = useState(false);
  const [aiError, setAiError] = useState('');
  const [verifyingAuth, setVerifyingAuth] = useState(false);

  // 最安送料・採算チェッカー
  const [expectedSalePrice, setExpectedSalePrice] = useState(0);
  const [feeChannelId, setFeeChannelId] =
    useState<(typeof SASAGE_FEE_CHANNELS)[number]['id']>('ヤフオク');
  const [manualFeeRateText, setManualFeeRateText] = useState('10');
  const [shippingSize, setShippingSize] = useState<ShippingSizeKey>('80サイズ');
  const [estimatedShipping, setEstimatedShipping] = useState<number>(
    getShippingRateForSize('80サイズ', settings),
  );
  const [saving, setSaving] = useState(false);

  const hasGeminiApiKey = Boolean(getStoredGeminiApiKey());

  const dealMap = useMemo(() => new Map(deals.map((d) => [d.id, d])), [deals]);
  const customerMap = useMemo(() => new Map(customers.map((c) => [c.id, c])), [customers]);

  const queueCounts = useMemo(() => {
    const waiting = items.filter(
      (it) => it.status === '未仕分け' || it.status === '出品準備中',
    ).length;
    const listed = items.filter((it) => it.status === '出品中').length;
    return { waiting, listed, unsold: waiting + listed };
  }, [items]);

  const filteredQueueItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return items
      .filter((item) => {
        if (queueFilter === 'QUEUE') {
          if (item.status !== '未仕分け' && item.status !== '出品準備中') return false;
        } else if (queueFilter === 'LISTED') {
          if (item.status !== '出品中') return false;
        } else {
          if (item.status === '売却済' || item.status === '処分・廃棄') return false;
        }
        if (!q) return true;
        return (
          item.name.toLowerCase().includes(q) ||
          item.kobutsuCategory.toLowerCase().includes(q) ||
          item.staffInstruction.toLowerCase().includes(q) ||
          (item.assignee ?? '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        // 滞留が長い未出品を優先
        const sa = calculateStagnation(a);
        const sb = calculateStagnation(b);
        return (sb.days ?? 0) - (sa.days ?? 0);
      });
  }, [items, queueFilter, searchQuery]);

  // 初回または外部指定アイテムIDを反映
  useEffect(() => {
    if (initialItemId) {
      const target = items.find((i) => i.id === initialItemId);
      if (target) {
        if (target.status === '出品中') {
          setQueueFilter('LISTED');
        } else {
          setQueueFilter('QUEUE');
        }
        setSelectedItemId(target.id);
      }
      onConsumeInitialItemId?.();
    }
  }, [initialItemId, items, onConsumeInitialItemId]);

  // 選択中のアイテムが消えた/未選択の場合はリスト先頭を選択
  useEffect(() => {
    if (selectedItemId && items.some((i) => i.id === selectedItemId)) return;
    if (filteredQueueItems.length > 0) {
      setSelectedItemId(filteredQueueItems[0].id);
    } else {
      setSelectedItemId(null);
    }
  }, [filteredQueueItems, items, selectedItemId]);

  const selectedItem = useMemo(
    () => items.find((it) => it.id === selectedItemId) ?? null,
    [items, selectedItemId],
  );

  // ストップウォッチ 1秒ティック
  useEffect(() => {
    if (!selectedItemId || !timerRunning) return;
    const id = window.setInterval(() => {
      setElapsedSeconds((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(id);
  }, [selectedItemId, timerRunning]);

  // 商品切り替え時にスタジオフォームを初期化
  useEffect(() => {
    if (!selectedItem) return;
    setElapsedSeconds(0);
    setTimerRunning(true);
    setManualPrepMinutes(
      typeof selectedItem.prepMinutes === 'number' ? selectedItem.prepMinutes : null,
    );
    setAssignee(selectedItem.assignee || settings.assignees[0] || '自分');
    setImages([]);
    setAdditionalMemo('');
    setAiError('');

    const needsAuth = requiresAuthenticityHighlight(selectedItem);
    setAuthenticityStatus(
      selectedItem.authenticityStatus ?? (needsAuth ? '要確認' : '不要'),
    );

    const existingDraft = selectedItem.aiDraft;
    const hints = extractPriceHintsFromText(selectedItem.staffInstruction);
    if (existingDraft) {
      setDraftTitle(existingDraft.title);
      setDraftCategory(existingDraft.suggestedCategory);
      setDraftConditionNote(existingDraft.conditionNote);
      setDraftDescription(existingDraft.description);
      setDraftPriceMin(existingDraft.suggestedPriceMin);
      setDraftPriceMax(existingDraft.suggestedPriceMax);
      setDraftGeneratedAt(existingDraft.generatedAt);
      setExpectedSalePrice(
        existingDraft.suggestedPriceMax || existingDraft.suggestedPriceMin || hints.startPrice || 0,
      );
    } else {
      setDraftTitle(selectedItem.name);
      setDraftCategory(selectedItem.kobutsuCategory);
      setDraftConditionNote('');
      setDraftDescription('');
      setDraftPriceMin(hints.floorPrice ?? 0);
      setDraftPriceMax(hints.startPrice ?? 0);
      setDraftGeneratedAt('');
      setExpectedSalePrice(hints.startPrice ?? 0);
    }

    const defaultSize: ShippingSizeKey =
      selectedItem.shippingSize &&
      (SHIPPING_SIZE_KEYS as readonly string[]).includes(selectedItem.shippingSize)
        ? (selectedItem.shippingSize as ShippingSizeKey)
        : '80サイズ';
    setShippingSize(defaultSize);
    setEstimatedShipping(
      typeof selectedItem.estimatedShipping === 'number'
        ? selectedItem.estimatedShipping
        : getShippingRateForSize(defaultSize, settings),
    );

    if (selectedItem.targetChannel === '自社EC・地域直販') {
      setFeeChannelId('自社EC・地域直販');
    } else {
      setFeeChannelId('ヤフオク');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedItem?.id]);

  // ストップウォッチまたは手動入力から確定ささげ時間(分)を計算
  const effectivePrepMinutes = useMemo(() => {
    if (manualPrepMinutes !== null) return Math.max(0, manualPrepMinutes);
    return Math.max(1, Math.round(elapsedSeconds / 60));
  }, [elapsedSeconds, manualPrepMinutes]);

  const selectedFeePreset =
    SASAGE_FEE_CHANNELS.find((c) => c.id === feeChannelId) ?? SASAGE_FEE_CHANNELS[0];
  const effectiveFeeRate =
    selectedFeePreset.feeRate !== null
      ? selectedFeePreset.feeRate
      : Math.min(100, parseDecimalInput(manualFeeRateText, 1));

  const profitability = useMemo(
    () =>
      calculateSasageProfitability({
        expectedSalePrice,
        feeRatePercent: effectiveFeeRate,
        shippingCost: estimatedShipping,
        prepMinutes: effectivePrepMinutes,
        hourlyWage: settings.hourlyWage,
        allocatedBuyPrice: selectedItem?.allocatedBuyPrice ?? null,
      }),
    [
      effectiveFeeRate,
      effectivePrepMinutes,
      estimatedShipping,
      expectedSalePrice,
      selectedItem?.allocatedBuyPrice,
      settings.hourlyWage,
    ],
  );

  const handleFilesSelected = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    const files = Array.from(fileList).filter(
      (f) => f.type.startsWith('image/') || /\.(jpe?g|png|webp|gif|bmp)$/i.test(f.name),
    );
    if (files.length === 0) {
      notify('error', '画像ファイル（JPG / PNG / WebP）を選択してください');
      return;
    }

    setImageProcessing(true);
    try {
      const converted: ResizedImageAsset[] = [];
      for (const file of files.slice(0, 8 - images.length)) {
        const asset = await resizeImageFileToJpeg(file, 1024, 0.82);
        converted.push(asset);
      }
      setImages((prev) => [...prev, ...converted]);
      notify('success', `${converted.length}枚の画像を軽量化（最大1024px）して読み込みました`);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : '画像の読み込みに失敗しました');
    } finally {
      setImageProcessing(false);
    }
  };

  const buildCurrentAiInput = () => ({
    itemName: selectedItem?.name ?? '',
    kobutsuCategory: selectedItem?.kobutsuCategory ?? '道具類',
    conditionRank: selectedItem?.conditionRank ?? 'B',
    unitType: selectedItem?.unitType ?? '単品',
    quantityOrWeight: selectedItem?.quantityOrWeight ?? '1点',
    allocatedBuyPrice: selectedItem?.allocatedBuyPrice ?? null,
    staffInstruction: selectedItem?.staffInstruction ?? '',
    additionalMemo,
    images: images.map((im) => ({ mimeType: im.mimeType, base64Data: im.base64Data })),
  });

  const applyDraftToForm = (draft: ItemAiDraft) => {
    setDraftTitle(draft.title);
    setDraftCategory(draft.suggestedCategory);
    setDraftConditionNote(draft.conditionNote);
    setDraftDescription(draft.description);
    setDraftPriceMin(draft.suggestedPriceMin);
    setDraftPriceMax(draft.suggestedPriceMax);
    setDraftGeneratedAt(draft.generatedAt);
    const midPrice =
      draft.suggestedPriceMin > 0 && draft.suggestedPriceMax > 0
        ? Math.round((draft.suggestedPriceMin + draft.suggestedPriceMax) / 2 / 100) * 100
        : draft.suggestedPriceMax || draft.suggestedPriceMin;
    if (midPrice > 0) {
      setExpectedSalePrice(midPrice);
    }
  };

  const handleRunAiGeneration = async (forceDemo = false) => {
    if (!selectedItem) return;
    setAiError('');

    const apiKey = getStoredGeminiApiKey();
    const input = buildCurrentAiInput();

    if (forceDemo || !apiKey) {
      const demoDraft = generateDemoSasageDraft(input);
      applyDraftToForm(demoDraft);
      notify(
        'success',
        forceDemo
          ? 'デモ生成モードで出品タイトル・説明文・相場レンジを作成しました'
          : 'Gemini APIキー未設定のため、デモ生成モードで原稿を作成しました',
      );
      return;
    }

    setAiGenerating(true);
    try {
      const draft = await generateSasageDraftWithGemini(input, apiKey);
      applyDraftToForm(draft);
      notify('success', 'Gemini AIで出品原稿と相場レンジを自動生成しました');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'AI生成に失敗しました';
      setAiError(msg);
      notify('error', msg);
    } finally {
      setAiGenerating(false);
    }
  };

  const handleCopyPrompt = async () => {
    if (!selectedItem) return;
    const prompt = buildCopyableSasagePrompt(buildCurrentAiInput());
    const ok = await copyTextToClipboard(prompt);
    notify(
      ok ? 'success' : 'error',
      ok
        ? 'ChatGPT / Gemini貼付用の画像査定プロンプトをコピーしました'
        : 'クリップボードへのコピーに失敗しました',
    );
  };

  const handleCopyBlock = async (kind: 'title' | 'description' | 'bundle') => {
    if (!selectedItem) return;
    let text = '';
    let label = '';
    if (kind === 'title') {
      text = draftTitle || selectedItem.name;
      label = 'タイトル';
    } else if (kind === 'description') {
      text = draftDescription || selectedItem.staffInstruction;
      label = '商品説明文';
    } else {
      text = [
        `【タイトル】\n${draftTitle || selectedItem.name}`,
        `【カテゴリ目安】\n${draftCategory || selectedItem.kobutsuCategory}`,
        draftConditionNote ? `【状態チェック】\n${draftConditionNote}` : '',
        `【商品説明文】\n${draftDescription || selectedItem.staffInstruction || ''}`,
        draftPriceMin || draftPriceMax
          ? `【想定販売価格】${formatYen(draftPriceMin)} 〜 ${formatYen(draftPriceMax)}`
          : '',
      ]
        .filter(Boolean)
        .join('\n\n');
      label = 'ヤフオク/メルカリ用一括テキスト';
    }
    const ok = await copyTextToClipboard(text);
    notify(ok ? 'success' : 'error', ok ? `${label}をコピーしました` : 'コピーに失敗しました');
  };

  const handleExternalAuthStub = async () => {
    if (!selectedItem) return;
    setVerifyingAuth(true);
    try {
      const provider = new StubExternalAuthenticityProvider();
      const res = await provider.verify({
        itemId: selectedItem.id,
        itemName: selectedItem.name,
        category: selectedItem.kobutsuCategory,
        images: images.map((im) => ({ mimeType: im.mimeType, base64Data: im.base64Data })),
      });
      setAuthenticityStatus(res.status);
      notify('success', `${provider.providerName}: ${res.note}`);
    } finally {
      setVerifyingAuth(false);
    }
  };

  const handleSelectShippingSize = (size: ShippingSizeKey) => {
    setShippingSize(size);
    setEstimatedShipping(getShippingRateForSize(size, settings));
  };

  const buildAiDraftPayload = (): ItemAiDraft | undefined => {
    if (
      !draftTitle.trim() &&
      !draftDescription.trim() &&
      !draftConditionNote.trim() &&
      draftPriceMin === 0 &&
      draftPriceMax === 0
    ) {
      return undefined;
    }
    return {
      title: draftTitle.trim() || selectedItem?.name || '',
      description: draftDescription.trim(),
      suggestedCategory: draftCategory.trim() || selectedItem?.kobutsuCategory || '',
      conditionNote: draftConditionNote.trim(),
      suggestedPriceMin: Math.max(0, Math.round(draftPriceMin)),
      suggestedPriceMax: Math.max(0, Math.round(draftPriceMax)),
      generatedAt: draftGeneratedAt || new Date().toISOString(),
    };
  };

  const handleSaveListing = async (completeListing: boolean) => {
    if (!selectedItem) return;
    setSaving(true);
    try {
      const targetChannelNext =
        completeListing && feeChannelId === '自社EC・地域直販'
          ? '自社EC・地域直販'
          : completeListing && (feeChannelId === 'ヤフオク' || feeChannelId === 'メルカリShops' || feeChannelId === 'Amazon' || feeChannelId === 'eBay')
            ? selectedItem.targetChannel === 'パート出品棚' ||
              selectedItem.targetChannel === '自社EC・地域直販'
              ? selectedItem.targetChannel
              : 'ネット単品'
            : selectedItem.targetChannel;

      const updated: Item = {
        ...selectedItem,
        status: completeListing
          ? '出品中'
          : selectedItem.status === '未仕分け'
            ? '出品準備中'
            : selectedItem.status,
        listedDate: completeListing ? selectedItem.listedDate || todayISO() : selectedItem.listedDate,
        targetChannel: targetChannelNext,
        assignee: assignee.trim() || '自分',
        prepMinutes: effectivePrepMinutes,
        shippingSize,
        estimatedShipping,
        authenticityStatus,
        aiDraft: buildAiDraftPayload(),
      };

      const remainingQueueIds = filteredQueueItems
        .filter((i) => i.id !== selectedItem.id)
        .map((i) => i.id);

      await saveItem(updated, true);
      if (completeListing) {
        notify(
          'success',
          `「${selectedItem.name}」を出品完了（出品中・${effectivePrepMinutes}分 / ${updated.assignee}）として登録しました`,
        );
        if (queueFilter === 'QUEUE' && remainingQueueIds.length > 0) {
          setSelectedItemId(remainingQueueIds[0]);
        }
      } else {
        notify('success', `「${selectedItem.name}」のささげ下書きを保存しました`);
      }
    } finally {
      setSaving(false);
    }
  };

  const handleSwitchToMarketBulk = async () => {
    if (!selectedItem) return;
    setSaving(true);
    try {
      await saveItem(
        {
          ...selectedItem,
          targetChannel: '市場山売り',
          assignee: assignee.trim() || selectedItem.assignee,
          shippingSize,
          estimatedShipping,
          aiDraft: buildAiDraftPayload(),
        },
        true,
      );
      notify('success', `「${selectedItem.name}」の予定出口を「市場山売り」へ変更しました`);
    } finally {
      setSaving(false);
    }
  };

  const handleExportEcGbpCsv = () => {
    const res = buildEcGbpListingCsv({ items });
    if (res.rowCount === 0) {
      notify('error', '現在「出品中」ステータスの商品がありません。');
      return;
    }
    downloadCsvFile(`自社EC_GBP出品用_${todayISO()}.csv`, res.csv);
    notify('success', `自社EC / Googleビジネスプロフィール用CSV（${res.rowCount}件）を出力しました`);
  };

  const parentDeal = selectedItem?.dealId ? dealMap.get(selectedItem.dealId) : undefined;
  const parentCustomer = parentDeal ? customerMap.get(parentDeal.customerId) : undefined;
  const selectedStagnation = selectedItem ? calculateStagnation(selectedItem) : null;
  const needsAuthHighlight = selectedItem ? requiresAuthenticityHighlight(selectedItem) : false;

  return (
    <div className="space-y-5">
      {/* ヘッダー */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">
            AIささげ・出品スタジオ
          </h1>
          <p className="mt-0.5 text-xs text-slate-500 sm:text-sm">
            撮影画像チェック・AI原稿生成・最安送料＆作業コスト採算判定・ワンクリック出品完了
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExportEcGbpCsv}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 sm:text-sm"
          >
            <Download className="h-4 w-4 text-[#1E3A8A]" />
            自社EC / GBP掲載用CSV出力（出品中 {queueCounts.listed}件）
          </button>
          <button
            type="button"
            onClick={() => setItemModalOpen(true)}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-[#1E3A8A] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#172D6B] sm:text-sm"
          >
            <Plus className="h-4 w-4" />
            新規商品を追加
          </button>
        </div>
      </div>

      {/* 対象商品セレクター＆ストップウォッチバー */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* 左カラム：出品待ち商品キュー */}
        <aside className="min-w-0 overflow-hidden rounded-xl border border-slate-200 bg-white lg:col-span-4 xl:col-span-4">
          <div className="border-b border-slate-200 p-3.5 space-y-2.5">
            <div className="grid grid-cols-3 gap-1 rounded-lg bg-slate-100 p-1">
              {(
                [
                  { id: 'QUEUE', label: `出品待ち (${queueCounts.waiting})` },
                  { id: 'LISTED', label: `出品中 (${queueCounts.listed})` },
                  { id: 'ALL_UNSOLD', label: `未売却 (${queueCounts.unsold})` },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setQueueFilter(tab.id)}
                  className={`min-h-[34px] rounded-md px-1.5 text-[11px] font-semibold transition-colors ${
                    queueFilter === tab.id
                      ? 'bg-white text-[#1E3A8A] shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="品名・指示メモ・担当者で検索..."
                className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-8 pr-2.5 text-xs focus:border-[#1E3A8A] focus:outline-none"
              />
            </div>
          </div>

          {filteredQueueItems.length === 0 ? (
            <div className="p-5 text-center text-xs text-slate-500">
              該当ステータスの商品はありません。上のボタンから新規商品を追加するかタブを切り替えてください。
            </div>
          ) : (
            <div className="flex max-h-[260px] gap-2 overflow-x-auto p-3 lg:max-h-[760px] lg:flex-col lg:overflow-y-auto lg:overflow-x-hidden">
              {filteredQueueItems.map((item) => {
                const isSelected = item.id === selectedItemId;
                const stagnation = calculateStagnation(item);
                const isBrand = requiresAuthenticityHighlight(item);
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setSelectedItemId(item.id)}
                    className={`w-[240px] shrink-0 rounded-lg border p-3 text-left transition-colors lg:w-full ${
                      isSelected
                        ? 'border-[#1E3A8A] bg-blue-50/70'
                        : 'border-slate-200 bg-white hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-1">
                      <span className="rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[10px] font-semibold text-slate-700">
                        {item.status} / ランク{item.conditionRank}
                      </span>
                      <StagnationBadge info={stagnation} />
                    </div>
                    <div className="mt-1.5 line-clamp-2 text-xs font-bold text-slate-900">
                      {item.name}
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[10px] text-slate-500">
                      <span>{item.targetChannel}</span>
                      {item.allocatedBuyPrice !== null && (
                        <span className="tabular-nums">
                          仕入 {formatYen(item.allocatedBuyPrice)}
                        </span>
                      )}
                      {isBrand && (
                        <span className="rounded bg-amber-100 px-1 py-0.5 font-semibold text-amber-800">
                          真贋確認
                        </span>
                      )}
                      {item.aiDraft && (
                        <span className="rounded bg-emerald-100 px-1 py-0.5 font-semibold text-emerald-800">
                          AI済
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </aside>

        {/* 右カラム：AIささげワークスペース */}
        <div className="min-w-0 space-y-4 lg:col-span-8 xl:col-span-8">
          {!selectedItem ? (
            <EmptyState
              title="出品作業を行う商品を選択してください"
              description="左のリストから商品を選ぶか、「新規商品を追加」ボタンから登録できます。"
            />
          ) : (
            <>
              {/* 選択商品コンテキスト＆ささげタイマー・担当者バー */}
              <section className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
                <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-semibold text-slate-700">
                        {selectedItem.kobutsuCategory}
                      </span>
                      <TargetChannelBadge channel={selectedItem.targetChannel} />
                      {selectedStagnation && <StagnationBadge info={selectedStagnation} />}
                    </div>
                    <h2 className="text-base font-bold text-slate-900 sm:text-lg">
                      {selectedItem.name}
                    </h2>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-slate-500">
                      <span>仕入 {formatDateJP(selectedItem.acquiredDate)}</span>
                      <span>数量 {selectedItem.quantityOrWeight}</span>
                      {selectedItem.allocatedBuyPrice !== null && (
                        <span className="font-semibold text-slate-700 tabular-nums">
                          配賦仕入 {formatYen(selectedItem.allocatedBuyPrice)}
                        </span>
                      )}
                      {parentDeal && (
                        <button
                          type="button"
                          onClick={() => onOpenDealDetail(parentDeal.id)}
                          className="font-medium text-[#1E3A8A] hover:underline"
                        >
                          {parentCustomer?.name ?? '案件'}（{parentDeal.slipNo || '伝票なし'}）
                        </button>
                      )}
                    </div>
                  </div>

                  {/* ストップウォッチ */}
                  <div className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
                    <div className="flex items-center gap-1.5">
                      <Timer className="h-4 w-4 text-[#1E3A8A]" />
                      <span className="text-sm font-bold text-slate-900 tabular-nums">
                        {formatTimerClock(elapsedSeconds)}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setTimerRunning((r) => !r)}
                      className="flex h-8 w-8 items-center justify-center rounded border border-slate-300 bg-white text-slate-700 hover:bg-slate-100"
                      aria-label={timerRunning ? 'タイマー一時停止' : 'タイマー再開'}
                    >
                      {timerRunning ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setElapsedSeconds(0);
                        setManualPrepMinutes(null);
                      }}
                      className="flex h-8 w-8 items-center justify-center rounded border border-slate-300 bg-white text-slate-700 hover:bg-slate-100"
                      aria-label="タイマーリセット"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                {selectedItem.staffInstruction && (
                  <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700">
                    <span className="font-semibold text-slate-900">現場指示メモ：</span>
                    {selectedItem.staffInstruction}
                  </div>
                )}

                {/* 担当者 & 所要時間（分） */}
                <div className="grid gap-3 border-t border-slate-200 pt-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">
                      ささげ・出品担当者
                    </label>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {settings.assignees.map((nameOption) => (
                        <button
                          key={nameOption}
                          type="button"
                          onClick={() => setAssignee(nameOption)}
                          className={`min-h-[32px] rounded-md border px-2.5 text-xs font-semibold transition-colors ${
                            assignee === nameOption
                              ? 'border-[#1E3A8A] bg-[#1E3A8A] text-white'
                              : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                          }`}
                        >
                          {nameOption}
                        </button>
                      ))}
                      <input
                        type="text"
                        value={assignee}
                        onChange={(e) => setAssignee(e.target.value)}
                        aria-label="担当者名入力"
                        placeholder="担当者名"
                        className="min-h-[32px] w-28 flex-1 rounded-md border border-slate-300 bg-white px-2.5 text-xs focus:border-[#1E3A8A] focus:outline-none"
                      />
                    </div>
                  </div>

                  <div>
                    <div className="mb-1 flex items-center justify-between text-xs font-semibold text-slate-700">
                      <span>ささげ所要時間（分・手動修正可）</span>
                      {manualPrepMinutes !== null && (
                        <button
                          type="button"
                          onClick={() => setManualPrepMinutes(null)}
                          className="text-[11px] font-medium text-[#1E3A8A] hover:underline"
                        >
                          タイマー連動に戻す
                        </button>
                      )}
                    </div>
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        inputMode="numeric"
                        value={String(effectivePrepMinutes)}
                        onChange={(e) => {
                          const v = Math.min(600, parseMoneyInput(e.target.value));
                          setManualPrepMinutes(v);
                        }}
                        aria-label="ささげ所要時間（分）"
                        className="min-h-[36px] w-24 rounded-lg border border-slate-300 bg-white px-2.5 text-sm font-bold text-slate-900 tabular-nums focus:border-[#1E3A8A] focus:outline-none"
                      />
                      <span className="text-xs text-slate-600">
                        分（推定作業費{' '}
                        <strong className="text-slate-900 tabular-nums">
                          {formatYen(profitability.laborCost)}
                        </strong>
                        ）
                      </span>
                    </div>
                  </div>
                </div>
              </section>

              {/* パネル1：画像アップロード＆AI自動生成 + 真贋チェック */}
              <section className="rounded-xl border border-slate-200 bg-white p-4 space-y-4">
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <h3 className="flex items-center gap-1.5 text-sm font-bold text-slate-900 sm:text-base">
                      <Sparkles className="h-4 w-4 text-[#1E3A8A]" />
                      1. 画像アップロード＆AI出品原稿生成
                    </h3>
                    <p className="text-xs text-slate-500">
                      画像はブラウザ内で長辺1024pxへ自動軽量化（LocalStorage節約のため原稿テキストのみ保存）
                    </p>
                  </div>
                  <span
                    className={`inline-flex items-center self-start rounded-md border px-2 py-0.5 text-[11px] font-semibold ${
                      hasGeminiApiKey
                        ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                        : 'border-slate-200 bg-slate-50 text-slate-600'
                    }`}
                  >
                    {hasGeminiApiKey
                      ? 'Gemini API連携有効（gemini-4-hydrogen）'
                      : 'APIキー未設定（デモ生成・プロンプトコピー対応）'}
                  </span>
                </div>

                {/* ドラッグ＆ドロップ＋カメラ入力 */}
                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    setIsDragging(true);
                  }}
                  onDragLeave={() => setIsDragging(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setIsDragging(false);
                    void handleFilesSelected(e.dataTransfer.files);
                  }}
                  className={`rounded-xl border-2 border-dashed p-4 text-center transition-colors ${
                    isDragging
                      ? 'border-[#1E3A8A] bg-blue-50/70'
                      : 'border-slate-300 bg-slate-50/60'
                  }`}
                >
                  <div className="flex flex-col items-center gap-2 sm:flex-row sm:justify-between sm:text-left">
                    <div className="text-xs text-slate-600">
                      <p className="font-semibold text-slate-800">
                        商品写真をドラッグ＆ドロップ、またはボタンから選択（最大8枚）
                      </p>
                      <p className="mt-0.5 text-[11px] text-slate-500">
                        傷・型番・付属品の写真を入れるとAI状態チェックコメントの精度が上がります
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center justify-center gap-2">
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        disabled={imageProcessing}
                        className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                      >
                        <ImagePlus className="h-4 w-4 text-[#1E3A8A]" />
                        画像を選択
                      </button>
                      <button
                        type="button"
                        onClick={() => cameraInputRef.current?.click()}
                        disabled={imageProcessing}
                        className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                      >
                        <Camera className="h-4 w-4 text-[#1E3A8A]" />
                        カメラ撮影
                      </button>
                    </div>
                  </div>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*"
                    multiple
                    onChange={(e) => {
                      void handleFilesSelected(e.target.files);
                      e.target.value = '';
                    }}
                    className="hidden"
                  />
                  <input
                    ref={cameraInputRef}
                    type="file"
                    accept="image/*"
                    capture="environment"
                    onChange={(e) => {
                      void handleFilesSelected(e.target.files);
                      e.target.value = '';
                    }}
                    className="hidden"
                  />

                  {images.length > 0 && (
                    <div className="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-4 md:grid-cols-6">
                      {images.map((img) => (
                        <div
                          key={img.id}
                          className="group relative overflow-hidden rounded-lg border border-slate-200 bg-white"
                        >
                          <img
                            src={img.dataUrl}
                            alt={img.fileName}
                            className="h-20 w-full object-cover"
                          />
                          <div className="px-1.5 py-1 text-left text-[10px] text-slate-500 truncate">
                            {Math.max(1, Math.round(img.compressedBytes / 1024))}KB ({img.width}x
                            {img.height})
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              setImages((prev) => prev.filter((item) => item.id !== img.id))
                            }
                            aria-label={`${img.fileName}を削除`}
                            className="absolute right-1 top-1 flex h-6 w-6 items-center justify-center rounded-full bg-slate-900/75 text-white hover:bg-red-600"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* 追加メモ＋生成ボタン群 */}
                <div className="space-y-2.5">
                  <input
                    type="text"
                    value={additionalMemo}
                    onChange={(e) => setAdditionalMemo(e.target.value)}
                    placeholder="写真からの補足メモ（例：通電OK、角スレ小、ACアダプタ欠品など）"
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs sm:text-sm focus:border-[#1E3A8A] focus:outline-none"
                  />

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void handleRunAiGeneration(false)}
                      disabled={aiGenerating}
                      className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg bg-[#1E3A8A] px-4 py-2 text-xs font-semibold text-white hover:bg-[#172D6B] disabled:opacity-60 sm:text-sm"
                    >
                      <Sparkles className="h-4 w-4" />
                      {aiGenerating ? 'AI解析・原稿生成中...' : 'AIで出品情報を自動生成'}
                    </button>

                    <button
                      type="button"
                      onClick={() => void handleRunAiGeneration(true)}
                      disabled={aiGenerating}
                      className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      <Wand2 className="h-4 w-4 text-[#1E3A8A]" />
                      デモ生成モード
                    </button>

                    <button
                      type="button"
                      onClick={() => void handleCopyPrompt()}
                      className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      <ClipboardCopy className="h-4 w-4 text-[#1E3A8A]" />
                      ChatGPT/Gemini用プロンプトをコピー
                    </button>
                  </div>

                  {aiError && (
                    <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                      {aiError}
                    </div>
                  )}
                </div>

                {/* 真贋チェック欄（ブランド・時計・貴金属・美術品はハイライト） */}
                <div
                  className={`rounded-xl border p-3.5 space-y-2 ${
                    needsAuthHighlight
                      ? 'border-amber-300 bg-amber-50/70'
                      : 'border-slate-200 bg-slate-50/50'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900">
                      {needsAuthHighlight ? (
                        <ShieldAlert className="h-4 w-4 text-amber-600" />
                      ) : (
                        <ShieldCheck className="h-4 w-4 text-slate-500" />
                      )}
                      <span>
                        真贋・コンプライアンス確認
                        {needsAuthHighlight && (
                          <span className="ml-1.5 text-amber-800">
                            （ブランド・時計・貴金属カテゴリ：出品前確認推奨）
                          </span>
                        )}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleExternalAuthStub()}
                      disabled={verifyingAuth}
                      className="rounded-md border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      外部真贋API連携（Entrupy等・接続テスト）
                    </button>
                  </div>

                  <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
                    {AUTHENTICITY_STATUSES.map((st) => (
                      <button
                        key={st}
                        type="button"
                        onClick={() => setAuthenticityStatus(st)}
                        className={`min-h-[36px] rounded-lg border px-2 text-xs font-semibold transition-colors ${
                          authenticityStatus === st
                            ? 'border-[#1E3A8A] bg-[#1E3A8A] text-white'
                            : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        {st}
                      </button>
                    ))}
                  </div>
                </div>

                {/* 編集可能な出品原稿フォーム */}
                <div className="grid gap-3 pt-1">
                  <div>
                    <div className="mb-1 flex items-center justify-between text-xs font-semibold text-slate-700">
                      <span>販路向けタイトル（検索キーワード込み・40文字前後）</span>
                      <span
                        className={`tabular-nums ${
                          draftTitle.length > 65 ? 'text-amber-700 font-bold' : 'text-slate-500'
                        }`}
                      >
                        {draftTitle.length}文字
                      </span>
                    </div>
                    <input
                      type="text"
                      value={draftTitle}
                      onChange={(e) => setDraftTitle(e.target.value)}
                      placeholder="例：【美品】SEIKO セイコー プレザージュ SARX035 自動巻 腕時計 箱付"
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium focus:border-[#1E3A8A] focus:outline-none"
                    />
                  </div>

                  <div className="grid gap-3 sm:grid-cols-3">
                    <div className="sm:col-span-3">
                      <label className="mb-1 block text-xs font-semibold text-slate-700">
                        推奨カテゴリ（ヤフオク / メルカリShops / 古物13区分）
                      </label>
                      <input
                        type="text"
                        value={draftCategory}
                        onChange={(e) => setDraftCategory(e.target.value)}
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs sm:text-sm focus:border-[#1E3A8A] focus:outline-none"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">
                      状態・傷のチェックコメント
                    </label>
                    <textarea
                      rows={2}
                      value={draftConditionNote}
                      onChange={(e) => setDraftConditionNote(e.target.value)}
                      placeholder="写真から読み取れる汚れ・スレ・欠品・動作確認要否..."
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs sm:text-sm focus:border-[#1E3A8A] focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">
                      そのまま貼れる商品説明文
                    </label>
                    <textarea
                      rows={6}
                      value={draftDescription}
                      onChange={(e) => setDraftDescription(e.target.value)}
                      placeholder="「AIで出品情報を自動生成」または「デモ生成モード」でテンプレートが自動入力されます..."
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs leading-relaxed sm:text-sm focus:border-[#1E3A8A] focus:outline-none"
                    />
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-slate-700">
                        想定販売価格（下限）
                      </label>
                      <CurrencyInput value={draftPriceMin} onChange={setDraftPriceMin} />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-slate-700">
                        想定販売価格（上限）
                      </label>
                      <CurrencyInput value={draftPriceMax} onChange={setDraftPriceMax} />
                    </div>
                  </div>
                </div>
              </section>

              {/* パネル2：最安送料＆出品採算（足切り）チェッカー */}
              <section className="rounded-xl border border-slate-200 bg-white p-4 space-y-4">
                <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <h3 className="flex items-center gap-1.5 text-sm font-bold text-slate-900 sm:text-base">
                      <Truck className="h-4 w-4 text-[#1E3A8A]" />
                      2. 最安送料＆出品採算（足切り）チェッカー
                    </h3>
                    <p className="text-xs text-slate-500">
                      想定売価 − 手数料 − 契約送料 − 出品作業コストで、ネット出品すべきか市場山売りへ回すべきか即時判定
                    </p>
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-3">
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">
                      採算計算に使う想定売価
                    </label>
                    <CurrencyInput value={expectedSalePrice} onChange={setExpectedSalePrice} />
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">
                      予定販路（手数料率）
                    </label>
                    <select
                      value={feeChannelId}
                      onChange={(e) =>
                        setFeeChannelId(
                          e.target.value as (typeof SASAGE_FEE_CHANNELS)[number]['id'],
                        )
                      }
                      aria-label="予定販路手数料プリセット"
                      className="min-h-[42px] w-full rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-semibold text-slate-800 focus:border-[#1E3A8A] focus:outline-none sm:text-sm"
                    >
                      {SASAGE_FEE_CHANNELS.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">
                      選択送料（設定運賃 / 手修正可）
                    </label>
                    <CurrencyInput value={estimatedShipping} onChange={setEstimatedShipping} />
                  </div>
                </div>

                {feeChannelId === '手動' && (
                  <div className="flex items-center gap-2">
                    <label className="text-xs font-semibold text-slate-700">手数料率 (%):</label>
                    <input
                      type="text"
                      inputMode="decimal"
                      value={manualFeeRateText}
                      onChange={(e) => setManualFeeRateText(e.target.value)}
                      className="w-24 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm font-semibold text-right tabular-nums"
                    />
                  </div>
                )}

                {/* サイズ区分クイックボタン（契約運賃を即反映） */}
                <div>
                  <div className="mb-1.5 text-xs font-semibold text-slate-700">
                    配送サイズ区分（設定画面の自社契約運賃を自動適用）
                  </div>
                  <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-5">
                    {SHIPPING_SIZE_KEYS.map((size) => {
                      const rate = getShippingRateForSize(size, settings);
                      const isActive = shippingSize === size;
                      return (
                        <button
                          key={size}
                          type="button"
                          onClick={() => handleSelectShippingSize(size)}
                          className={`rounded-lg border px-2 py-1.5 text-left transition-colors ${
                            isActive
                              ? 'border-[#1E3A8A] bg-blue-50 text-[#1E3A8A]'
                              : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                          }`}
                        >
                          <div className="truncate text-[11px] font-bold">{size}</div>
                          <div className="text-[10px] text-slate-500 tabular-nums">
                            {formatYen(rate)}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* リアルタイム採算結果＋判定バッジ */}
                <div
                  className={`rounded-xl border p-4 space-y-3 ${
                    profitability.recommendation === 'ec_single'
                      ? 'border-blue-200 bg-blue-50/50'
                      : 'border-red-200 bg-red-50/60'
                  }`}
                >
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex items-center gap-2">
                      {profitability.recommendation === 'ec_single' ? (
                        <span className="inline-flex items-center gap-1.5 rounded-lg bg-[#1E3A8A] px-3 py-1.5 text-xs font-bold text-white sm:text-sm">
                          <CheckCircle2 className="h-4 w-4" />
                          自社EC/ネット出品すべき（黒字）
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-3 py-1.5 text-xs font-bold text-white sm:text-sm">
                          <AlertTriangle className="h-4 w-4" />
                          市場山売り・まとめ売りへ回すべき（コスト負け）
                        </span>
                      )}
                    </div>

                    {profitability.recommendation === 'bulk_market' &&
                      selectedItem.targetChannel !== '市場山売り' && (
                        <button
                          type="button"
                          onClick={() => void handleSwitchToMarketBulk()}
                          disabled={saving}
                          className="inline-flex min-h-[36px] items-center rounded-lg border border-red-300 bg-white px-3 py-1 text-xs font-semibold text-red-700 hover:bg-red-50"
                        >
                          予定出口を「市場山売り」へ変更する
                        </button>
                      )}
                  </div>

                  <div className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-5">
                    <div className="rounded-lg border border-slate-200 bg-white p-2.5">
                      <div className="text-slate-500">想定売価</div>
                      <div className="mt-0.5 font-bold text-slate-900 tabular-nums">
                        {formatYen(profitability.expectedSalePrice)}
                      </div>
                    </div>
                    <div className="rounded-lg border border-slate-200 bg-white p-2.5">
                      <div className="text-slate-500">
                        手数料 ({effectiveFeeRate}%)
                      </div>
                      <div className="mt-0.5 font-semibold text-slate-700 tabular-nums">
                        -{formatYen(profitability.feeAmount)}
                      </div>
                    </div>
                    <div className="rounded-lg border border-slate-200 bg-white p-2.5">
                      <div className="text-slate-500">送料 ({shippingSize})</div>
                      <div className="mt-0.5 font-semibold text-slate-700 tabular-nums">
                        -{formatYen(profitability.shippingCost)}
                      </div>
                    </div>
                    <div className="rounded-lg border border-slate-200 bg-white p-2.5">
                      <div className="text-slate-500">
                        作業費 ({effectivePrepMinutes}分)
                      </div>
                      <div className="mt-0.5 font-semibold text-slate-700 tabular-nums">
                        -{formatYen(profitability.laborCost)}
                      </div>
                    </div>
                    <div className="col-span-2 rounded-lg border border-slate-300 bg-white p-2.5 sm:col-span-1">
                      <div className="text-slate-500">作業費控除後の残高</div>
                      <div
                        className={`mt-0.5 text-sm font-bold tabular-nums ${
                          profitability.netProceedsAfterPrep <= 0
                            ? 'text-red-600'
                            : 'text-[#1E3A8A]'
                        }`}
                      >
                        {formatSignedYen(profitability.netProceedsAfterPrep)}
                      </div>
                      {profitability.profitAfterBuyCost !== null && (
                        <div className="text-[10px] text-slate-500 tabular-nums">
                          仕入差引後 {formatSignedYen(profitability.profitAfterBuyCost)}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              </section>

              {/* パネル3：ワンクリックコピー＆出品完了 */}
              <section className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void handleCopyBlock('title')}
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    <Copy className="h-3.5 w-3.5 text-[#1E3A8A]" />
                    タイトルコピー
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleCopyBlock('description')}
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    <FileText className="h-3.5 w-3.5 text-[#1E3A8A]" />
                    説明文コピー
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleCopyBlock('bundle')}
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    <ClipboardCopy className="h-3.5 w-3.5 text-[#1E3A8A]" />
                    ヤフオク/メルカリ用一括コピー
                  </button>
                </div>

                <div className="flex flex-col gap-2.5 border-t border-slate-200 pt-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="text-xs text-slate-500">
                    「出品完了にする」でステータスを <strong className="text-slate-800">出品中</strong>
                    、出品完了日を <strong className="text-slate-800">{todayISO()}</strong>、作業時間{' '}
                    <strong className="text-slate-800 tabular-nums">{effectivePrepMinutes}分</strong>
                    （担当：{assignee || '自分'}）で記録します。
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void handleSaveListing(false)}
                      disabled={saving}
                      className="min-h-[44px] rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60 sm:text-sm"
                    >
                      下書き保存
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleSaveListing(true)}
                      disabled={saving}
                      className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg bg-[#1E3A8A] px-5 py-2 text-xs font-bold text-white hover:bg-[#172D6B] disabled:opacity-60 sm:text-sm"
                    >
                      <CheckCircle2 className="h-4 w-4" />
                      出品完了にする
                    </button>
                  </div>
                </div>
              </section>
            </>
          )}
        </div>
      </div>

      <ItemFormModal
        isOpen={itemModalOpen}
        onClose={() => setItemModalOpen(false)}
        onSaved={(savedItem) => {
          setSelectedItemId(savedItem.id);
          if (savedItem.status === '出品中') {
            setQueueFilter('LISTED');
          } else {
            setQueueFilter('QUEUE');
          }
        }}
      />
    </div>
  );
}
