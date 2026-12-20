import React, { createContext, useCallback, useContext, useState } from 'react';
import {
  api,
  AuthUser,
  SavedCalculation,
  SavedDeductionRecord,
  SavedIncomeRecord,
  setAuthToken,
  UserProfileData,
} from '../services/api.ts';
import { TaxInput } from '../tax_engine/types.ts';
import { EMPTY_TAX_INPUT } from '../utils/format.ts';

interface AppContextValue {
  user: AuthUser | null;
  profile: UserProfileData | null;
  calculations: SavedCalculation[];
  incomeRecords: SavedIncomeRecord[];
  deductionRecords: SavedDeductionRecord[];
  activeDraft: TaxInput;
  loadingWorkspace: boolean;
  setActiveDraft: React.Dispatch<React.SetStateAction<TaxInput>>;
  loginUser: (token: string, user: AuthUser) => Promise<void>;
  logoutUser: () => Promise<void>;
  refreshWorkspace: () => Promise<void>;
}

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [profile, setProfile] = useState<UserProfileData | null>(null);
  const [calculations, setCalculations] = useState<SavedCalculation[]>([]);
  const [incomeRecords, setIncomeRecords] = useState<SavedIncomeRecord[]>([]);
  const [deductionRecords, setDeductionRecords] = useState<SavedDeductionRecord[]>([]);
  const [activeDraft, setActiveDraft] = useState<TaxInput>(EMPTY_TAX_INPUT);
  const [loadingWorkspace, setLoadingWorkspace] = useState(false);

  const refreshWorkspace = useCallback(async () => {
    setLoadingWorkspace(true);
    try {
      const [profRes, calcRes, incRes, dedRes] = await Promise.all([
        api.getProfile(),
        api.getTaxHistory(),
        api.listIncome(),
        api.listDeductions(),
      ]);
      setProfile(profRes.profile);
      setCalculations(calcRes.calculations);
      setIncomeRecords(incRes.records);
      setDeductionRecords(dedRes.records);

      if (calcRes.calculations.length > 0) {
        setActiveDraft(calcRes.calculations[0].input);
      } else {
        setActiveDraft((prev) => ({
          ...prev,
          financialYear: profRes.profile.defaultFy,
          ageGroup: profRes.profile.ageGroup,
          employmentType: profRes.profile.employmentType,
          isMetro: profRes.profile.isMetro,
          isGovtEmployee: profRes.profile.isGovtEmployee,
        }));
      }
    } finally {
      setLoadingWorkspace(false);
    }
  }, []);

  const loginUser = useCallback(
    async (token: string, loggedInUser: AuthUser) => {
      setAuthToken(token);
      try {
        await refreshWorkspace();
        setUser(loggedInUser);
      } catch (err) {
        setAuthToken(null);
        setUser(null);
        throw err;
      }
    },
    [refreshWorkspace]
  );

  const logoutUser = useCallback(async () => {
    try {
      await api.logout();
    } catch {
      // Ignore network errors on logout
    }
    setAuthToken(null);
    setUser(null);
    setProfile(null);
    setCalculations([]);
    setIncomeRecords([]);
    setDeductionRecords([]);
    setActiveDraft(EMPTY_TAX_INPUT);
  }, []);

  return (
    <AppContext.Provider
      value={{
        user,
        profile,
        calculations,
        incomeRecords,
        deductionRecords,
        activeDraft,
        loadingWorkspace,
        setActiveDraft,
        loginUser,
        logoutUser,
        refreshWorkspace,
      }}
    >
      {children}
    </AppContext.Provider>
  );
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
