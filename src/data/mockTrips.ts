import type { TripRecord } from '../domain/types';

export function createMockTrips(): TripRecord[] {
  const baseTs = '2026-06-01T12:00:00.000Z';

  return [
    {
      id: 'mock-china-south-2025',
      countryCodes: ['CHN', 'HKG'],
      startDate: { year: 2025, month: 4, day: 4 },
      endDate: { year: 2025, month: 4, day: 20 },
      notes:
        'High-speed rail journey from Shanghai down to the Li River karst peaks in Guilin, dim sum in Guangzhou, tech markets in Shenzhen, and Victoria Peak at sunset.\nPhoto album: https://photos.example.com/china-hk-2025',
      stopovers: [
        { id: 'ms-shanghai', name: 'Shanghai', countryCode: 'CHN', lon: 121.4737, lat: 31.2304 },
        { id: 'ms-guilin', name: 'Guilin', countryCode: 'CHN', lon: 110.2902, lat: 25.2736 },
        { id: 'ms-guangzhou', name: 'Guangzhou', countryCode: 'CHN', lon: 113.2644, lat: 23.1291 },
        { id: 'ms-shenzhen', name: 'Shenzhen', countryCode: 'CHN', lon: 114.0579, lat: 22.5431 },
        { id: 'ms-hk', name: 'Hong Kong', countryCode: 'HKG', lon: 114.1694, lat: 22.3193 },
      ],
      createdAt: '2025-04-21T10:00:00.000Z',
      updatedAt: baseTs,
    },
    {
      id: 'mock-china-north-2023',
      countryCodes: ['CHN'],
      startDate: { year: 2023, month: 10 },
      notes:
        'Autumn loop across northern and central China: Great Wall at Mutianyu, Terracotta Warriors in Xi’an, and spicy hotpot in Chengdu.',
      stopovers: [
        { id: 'ms-beijing', name: 'Beijing', countryCode: 'CHN', lon: 116.4074, lat: 39.9042 },
        { id: 'ms-xian', name: "Xi'an", countryCode: 'CHN', lon: 108.9398, lat: 34.3416 },
        { id: 'ms-chengdu', name: 'Chengdu', countryCode: 'CHN', lon: 104.0668, lat: 30.5728 },
      ],
      createdAt: '2023-10-28T10:00:00.000Z',
      updatedAt: baseTs,
    },
    {
      id: 'mock-canary-2026',
      countryCodes: ['ES-CN'],
      startDate: { year: 2026, month: 1, day: 18 },
      endDate: { year: 2026, month: 1, day: 26 },
      notes: 'Winter escape hiking Mount Teide and stargazing above the cloud layer in Tenerife.',
      createdAt: '2026-01-27T10:00:00.000Z',
      updatedAt: baseTs,
    },
    {
      id: 'mock-alps-rail-2025',
      countryCodes: ['FRA', 'CHE', 'ITA'],
      startDate: { year: 2025, month: 7 },
      endDate: { year: 2025, month: 8 },
      notes:
        'Summer scenic train trip across the Alps—bouchons in Lyon, lakeside walks in Geneva, mountain passes around Interlaken, and espresso in Milan.',
      stopovers: [
        { id: 'ms-lyon', name: 'Lyon', countryCode: 'FRA', lon: 4.8357, lat: 45.764 },
        { id: 'ms-geneva', name: 'Geneva', countryCode: 'CHE', lon: 6.1432, lat: 46.2044 },
        { id: 'ms-interlaken', name: 'Interlaken', countryCode: 'CHE', lon: 7.8632, lat: 46.6863 },
        { id: 'ms-milan', name: 'Milan', countryCode: 'ITA', lon: 9.19, lat: 45.4642 },
      ],
      createdAt: '2025-08-12T10:00:00.000Z',
      updatedAt: baseTs,
    },
    {
      id: 'mock-japan-autumn-2024',
      countryCodes: ['JPN'],
      startDate: { year: 2024, month: 11, day: 8 },
      endDate: { year: 2024, month: 11, day: 22 },
      notes:
        'Peak momiji season! Ryokan stay in Hakone with a clear view of Mount Fuji, early-morning shrines in Kyoto, and street food in Dotonbori.\nPhotos: https://photos.example.com/japan-autumn-2024',
      stopovers: [
        { id: 'ms-tokyo', name: 'Tokyo', countryCode: 'JPN', lon: 139.6917, lat: 35.6895 },
        { id: 'ms-hakone', name: 'Hakone', countryCode: 'JPN', lon: 139.1069, lat: 35.2324 },
        { id: 'ms-kyoto', name: 'Kyoto', countryCode: 'JPN', lon: 135.7681, lat: 35.0116 },
        { id: 'ms-osaka', name: 'Osaka', countryCode: 'JPN', lon: 135.5023, lat: 34.6937 },
      ],
      createdAt: '2024-11-23T10:00:00.000Z',
      updatedAt: baseTs,
    },
    {
      id: 'mock-med-islands-2024',
      countryCodes: ['FR-20R', 'IT-88', 'IT-82'],
      startDate: { year: 2024, month: 7, day: 12 },
      endDate: { year: 2024, month: 7, day: 24 },
      notes:
        'Ferry-hopping across Corsica, Sardinia, and Sicily—limestone cliffs in Bonifacio, turquoise coves, and arancini in Palermo.',
      stopovers: [
        { id: 'ms-bastia', name: 'Bastia', countryCode: 'FR-20R', lon: 9.4509, lat: 42.6973 },
        { id: 'ms-ajaccio', name: 'Ajaccio', countryCode: 'FR-20R', lon: 8.7386, lat: 41.9192 },
        { id: 'ms-cagliari', name: 'Cagliari', countryCode: 'IT-88', lon: 9.1217, lat: 39.2238 },
        { id: 'ms-palermo', name: 'Palermo', countryCode: 'IT-82', lon: 13.3615, lat: 38.1157 },
      ],
      createdAt: '2024-07-25T10:00:00.000Z',
      updatedAt: baseTs,
    },
    {
      id: 'mock-andes-galapagos-2024',
      countryCodes: ['PER', 'ECU', 'EC-W'],
      startDate: { year: 2024, month: 3, day: 28 },
      endDate: { year: 2024, month: 4, day: 9 },
      notes:
        'From ceviche in Lima and sunrise over the Sacred Valley in Cusco to snorkeling with sea lions in the Galápagos.\nJournal: https://notes.example.com/andes-2024',
      stopovers: [
        { id: 'ms-lima', name: 'Lima', countryCode: 'PER', lon: -77.0428, lat: -12.0464 },
        { id: 'ms-cusco', name: 'Cusco', countryCode: 'PER', lon: -71.9675, lat: -13.5319 },
        { id: 'ms-quito', name: 'Quito', countryCode: 'ECU', lon: -78.4678, lat: -0.1807 },
        { id: 'ms-galapagos', name: 'Puerto Ayora', countryCode: 'EC-W', lon: -90.3138, lat: -0.7436 },
      ],
      createdAt: '2024-04-10T10:00:00.000Z',
      updatedAt: baseTs,
    },
    {
      id: 'mock-portugal-azores-2023',
      countryCodes: ['PRT', 'PT-20'],
      startDate: { year: 2023, month: 5, day: 14 },
      notes:
        'Pastéis de nata in Lisbon, riverside sunsets in Porto, then a flight out to São Miguel for crater lakes and hot springs.',
      stopovers: [
        { id: 'ms-lisbon', name: 'Lisbon', countryCode: 'PRT', lon: -9.1393, lat: 38.7223 },
        { id: 'ms-porto', name: 'Porto', countryCode: 'PRT', lon: -8.6291, lat: 41.1579 },
        { id: 'ms-ponta-delgada', name: 'Ponta Delgada', countryCode: 'PT-20', lon: -25.6756, lat: 37.7412 },
      ],
      createdAt: '2023-05-20T10:00:00.000Z',
      updatedAt: baseTs,
    },
    {
      id: 'mock-spain-2022',
      countryCodes: ['ESP'],
      startDate: { year: 2022, month: 9 },
      notes: 'Late-summer Andalusia rail loop—Prado museum, Alcázar of Seville, and Alhambra at dusk.',
      stopovers: [
        { id: 'ms-madrid', name: 'Madrid', countryCode: 'ESP', lon: -3.7038, lat: 40.4168 },
        { id: 'ms-seville', name: 'Seville', countryCode: 'ESP', lon: -5.9845, lat: 37.3891 },
        { id: 'ms-granada', name: 'Granada', countryCode: 'ESP', lon: -3.5986, lat: 37.1773 },
      ],
      createdAt: '2022-09-18T10:00:00.000Z',
      updatedAt: baseTs,
    },
    {
      id: 'mock-morocco-2021',
      countryCodes: ['MAR'],
      startDate: { year: 2021 },
      notes: '',
      stopovers: [
        { id: 'ms-marrakech', name: 'Marrakech', countryCode: 'MAR', lon: -7.9811, lat: 31.6295 },
        { id: 'ms-fes', name: 'Fes', countryCode: 'MAR', lon: -5.0003, lat: 34.0181 },
        { id: 'ms-chefchaouen', name: 'Chefchaouen', countryCode: 'MAR', lon: -5.2684, lat: 35.1688 },
      ],
      createdAt: '2021-11-05T10:00:00.000Z',
      updatedAt: baseTs,
    },
    {
      id: 'mock-japan-2019',
      countryCodes: ['JPN'],
      startDate: { year: 2019 },
      notes: 'First visit to Japan—snow festival in Sapporo and ramen in every neighborhood.',
      createdAt: '2019-02-15T10:00:00.000Z',
      updatedAt: baseTs,
    },
    {
      id: 'mock-iceland-undated',
      countryCodes: ['ISL'],
      notes: 'Ring Road campervan adventure—black sand beaches, puffins, and geothermal lagoons.',
      createdAt: '2020-08-01T10:00:00.000Z',
      updatedAt: baseTs,
    },
  ];
}
