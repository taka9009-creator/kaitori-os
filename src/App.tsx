import { useState } from 'react';
import { AppDataProvider, useAppData } from './context/AppDataContext';
import { AppShell } from './components/layout/AppShell';
import type { AppTab, QuickEntryDraft } from './types/domain';
import { DashboardPage } from './pages/DashboardPage';
import { DealsPage } from './pages/DealsPage';
import { QuickEntryPage } from './pages/QuickEntryPage';
import { AppraisalToolPage } from './pages/AppraisalToolPage';
import { SasageStudioPage } from './pages/SasageStudioPage';
import { InventoryBoardPage } from './pages/InventoryBoardPage';
import { SalesAndMasterPage } from './pages/SalesAndMasterPage';

function MainContent() {
  const { isLoading } = useAppData();
  const [activeTab, setActiveTab] = useState<AppTab>('dashboard');
  const [selectedDealId, setSelectedDealId] = useState<string | null>(null);
  const [inventoryAlertShortcut, setInventoryAlertShortcut] = useState(false);
  const [quickEntryDraft, setQuickEntryDraft] = useState<QuickEntryDraft | null>(null);
  const [sasageTargetItemId, setSasageTargetItemId] = useState<string | null>(null);

  const handleSelectTab = (tab: AppTab) => {
    setActiveTab(tab);
    if (tab !== 'deals') {
      setSelectedDealId(null);
    }
  };

  const handleOpenDealDetail = (dealId: string) => {
    setSelectedDealId(dealId);
    setActiveTab('deals');
  };

  const handleOpenInventoryAlerts = () => {
    setInventoryAlertShortcut(true);
    setActiveTab('inventory');
  };

  const handleTransferToQuickEntry = (draft: QuickEntryDraft) => {
    setQuickEntryDraft(draft);
    setActiveTab('quick-entry');
  };

  const handleOpenSasageItem = (itemId: string) => {
    setSasageTargetItemId(itemId);
    setActiveTab('sasage-studio');
  };

  if (isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F8FAFC] text-sm font-medium text-slate-600">
        出張買取OSを読み込み中...
      </div>
    );
  }

  return (
    <AppShell activeTab={activeTab} onSelectTab={handleSelectTab}>
      {activeTab === 'dashboard' && (
        <DashboardPage
          onNavigateTab={handleSelectTab}
          onOpenDealDetail={handleOpenDealDetail}
          onOpenInventoryAlerts={handleOpenInventoryAlerts}
          onOpenSasageItem={handleOpenSasageItem}
        />
      )}
      {activeTab === 'deals' && (
        <DealsPage
          selectedDealId={selectedDealId}
          onSelectDealId={setSelectedDealId}
        />
      )}
      {activeTab === 'quick-entry' && (
        <QuickEntryPage
          onOpenDealDetail={handleOpenDealDetail}
          initialDraft={quickEntryDraft}
          onConsumeDraft={() => setQuickEntryDraft(null)}
        />
      )}
      {activeTab === 'appraisal' && (
        <AppraisalToolPage onTransferToQuickEntry={handleTransferToQuickEntry} />
      )}
      {activeTab === 'sasage-studio' && (
        <SasageStudioPage
          initialItemId={sasageTargetItemId}
          onConsumeInitialItemId={() => setSasageTargetItemId(null)}
          onOpenDealDetail={handleOpenDealDetail}
        />
      )}
      {activeTab === 'inventory' && (
        <InventoryBoardPage
          initialAlertOnly={inventoryAlertShortcut}
          onConsumeInitialAlertFlag={() => setInventoryAlertShortcut(false)}
          onOpenDealDetail={handleOpenDealDetail}
          onOpenSasageItem={handleOpenSasageItem}
        />
      )}
      {activeTab === 'sales-master' && (
        <SalesAndMasterPage onOpenDealDetail={handleOpenDealDetail} />
      )}
    </AppShell>
  );
}

export function App() {
  return (
    <AppDataProvider>
      <MainContent />
    </AppDataProvider>
  );
}

export default App;
