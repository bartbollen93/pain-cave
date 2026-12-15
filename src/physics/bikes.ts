export type Position = 'hoods' | 'drops' | 'aero'
export const POSITIONS: Position[] = ['hoods', 'drops', 'aero']
export type BikeType = 'road' | 'road-clipons' | 'gravel' | 'tt'

// CdA in m²
export const BIKE_PRESETS: Record<BikeType, Partial<Record<Position, number>>> = {
  road: { hoods: 0.32, drops: 0.29 },
  'road-clipons': { hoods: 0.32, drops: 0.29, aero: 0.26 },
  gravel: { hoods: 0.36, drops: 0.32 },
  tt: { hoods: 0.3, aero: 0.23 },
}
