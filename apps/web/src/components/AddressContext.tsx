"use client";

import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { useAuth } from "@/components/AuthProvider";
import { addressesApi, type SavedAddressData } from "@/lib/api";

const STORAGE_KEY = "twiggy_genie_selected_address_id";

interface AddressContextValue {
  addresses: SavedAddressData[];
  selectedAddress: SavedAddressData | null;
  activeCity: string;
  selectAddress: (addressId: string) => void;
  refreshAddresses: () => Promise<void>;
}

const AddressContext = createContext<AddressContextValue | null>(null);

export function AddressProvider({ children }: { children: React.ReactNode }) {
  const { user, profile } = useAuth();
  const [addresses, setAddresses] = useState<SavedAddressData[]>([]);
  const [selectedId, setSelectedId] = useState<string>("");

  const refreshAddresses = useCallback(async () => {
    if (!user) {
      setAddresses([]);
      setSelectedId("");
      return;
    }
    try {
      const res = await addressesApi.list();
      setAddresses(res.addresses);

      const saved =
        typeof window !== "undefined" ? window.localStorage.getItem(STORAGE_KEY) : null;
      const matched = saved ? res.addresses.find((a) => a.id === saved) : undefined;
      const fallback = res.addresses.find((a) => a.isDefault) ?? res.addresses[0];
      const chosen = matched ?? fallback;
      setSelectedId(chosen?.id ?? "");
    } catch {
      // Keep prior state silently on transient error.
    }
  }, [user]);

  useEffect(() => {
    void refreshAddresses();
  }, [refreshAddresses]);

  const selectAddress = useCallback((addressId: string) => {
    setSelectedId(addressId);
    if (typeof window !== "undefined") {
      window.localStorage.setItem(STORAGE_KEY, addressId);
    }
  }, []);

  const selectedAddress = addresses.find((a) => a.id === selectedId) ?? addresses[0] ?? null;
  const activeCity = selectedAddress?.city ?? profile?.defaultCity ?? "";

  return (
    <AddressContext.Provider
      value={{ addresses, selectedAddress, activeCity, selectAddress, refreshAddresses }}
    >
      {children}
    </AddressContext.Provider>
  );
}

export function useSelectedAddress(): AddressContextValue {
  const ctx = useContext(AddressContext);
  if (!ctx) {
    throw new Error("useSelectedAddress must be used within AddressProvider.");
  }
  return ctx;
}
