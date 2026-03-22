import { create } from 'zustand'

interface BoardState {
  facilityId: string | null
  selectedDeptIdx: number
  selectedCellIdx: number
  selectedDay: { cat: string; day: number } | null
  setFacility: (id: string) => void
  setDept: (idx: number) => void
  setCell: (idx: number) => void
  selectDay: (cat: string, day: number) => void
  clearSelection: () => void
}

export const useBoardStore = create<BoardState>((set) => ({
  facilityId: null,
  selectedDeptIdx: 0,
  selectedCellIdx: 0,
  selectedDay: null,
  setFacility: (id) => set({ facilityId: id, selectedDeptIdx: 0, selectedCellIdx: 0, selectedDay: null }),
  setDept: (idx) => set({ selectedDeptIdx: idx, selectedCellIdx: 0, selectedDay: null }),
  setCell: (idx) => set({ selectedCellIdx: idx, selectedDay: null }),
  selectDay: (cat, day) => set({ selectedDay: { cat, day } }),
  clearSelection: () => set({ selectedDay: null }),
}))
