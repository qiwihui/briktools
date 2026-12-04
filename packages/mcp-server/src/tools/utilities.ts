import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import QRCode from 'qrcode';
import { z } from 'zod';
import { fail, getToolAnnotations, ok } from '../config.js';

export type UnitCategory =
  | 'Length'
  | 'Area'
  | 'Volume'
  | 'Mass'
  | 'Temperature'
  | 'Speed'
  | 'Time'
  | 'Data'
  | 'Pressure'
  | 'Energy'
  | 'Angle';

interface UnitDef {
  id: string;
  name: string;
  symbol: string;
  aliases?: string[];
  toBase?: number;
  toBaseFn?: (v: number) => number;
  fromBaseFn?: (v: number) => number;
}

const UNIT_CATALOG: Record<UnitCategory, UnitDef[]> = {
  Length: [
    { id: 'm', name: 'Meter', symbol: 'm', aliases: ['meter', 'meters'], toBase: 1 },
    { id: 'km', name: 'Kilometer', symbol: 'km', aliases: ['kilometer', 'kilometers'], toBase: 1000 },
    { id: 'cm', name: 'Centimeter', symbol: 'cm', aliases: ['centimeter', 'centimeters'], toBase: 0.01 },
    { id: 'mm', name: 'Millimeter', symbol: 'mm', aliases: ['millimeter', 'millimeters'], toBase: 0.001 },
    { id: 'um', name: 'Micrometer', symbol: 'µm', aliases: ['micrometer', 'micron'], toBase: 1e-6 },
    { id: 'nm', name: 'Nanometer', symbol: 'nm', aliases: ['nanometer'], toBase: 1e-9 },
    { id: 'mi', name: 'Mile', symbol: 'mi', aliases: ['mile', 'miles'], toBase: 1609.344 },
    { id: 'yd', name: 'Yard', symbol: 'yd', aliases: ['yard', 'yards'], toBase: 0.9144 },
    { id: 'ft', name: 'Foot', symbol: 'ft', aliases: ['foot', 'feet'], toBase: 0.3048 },
    { id: 'in', name: 'Inch', symbol: 'in', aliases: ['inch', 'inches'], toBase: 0.0254 },
    { id: 'nmi', name: 'Nautical Mile', symbol: 'nmi', aliases: ['nautical_mile'], toBase: 1852 },
  ],
  Area: [
    { id: 'm2', name: 'Square Meter', symbol: 'm²', aliases: ['sqm'], toBase: 1 },
    { id: 'km2', name: 'Square Kilometer', symbol: 'km²', aliases: ['sqkm'], toBase: 1e6 },
    { id: 'cm2', name: 'Square Centimeter', symbol: 'cm²', aliases: ['sqcm'], toBase: 1e-4 },
    { id: 'mm2', name: 'Square Millimeter', symbol: 'mm²', aliases: ['sqmm'], toBase: 1e-6 },
    { id: 'ha', name: 'Hectare', symbol: 'ha', aliases: ['hectare', 'hectares'], toBase: 10000 },
    { id: 'acre', name: 'Acre', symbol: 'ac', aliases: ['acres'], toBase: 4046.8564224 },
    { id: 'mi2', name: 'Square Mile', symbol: 'mi²', aliases: ['sqmi'], toBase: 2589988.110336 },
    { id: 'yd2', name: 'Square Yard', symbol: 'yd²', aliases: ['sqyd'], toBase: 0.83612736 },
    { id: 'ft2', name: 'Square Foot', symbol: 'ft²', aliases: ['sqft'], toBase: 0.09290304 },
    { id: 'in2', name: 'Square Inch', symbol: 'in²', aliases: ['sqin'], toBase: 0.00064516 },
  ],
  Volume: [
    { id: 'L', name: 'Liter', symbol: 'L', aliases: ['l', 'liter', 'litre'], toBase: 1 },
    { id: 'mL', name: 'Milliliter', symbol: 'mL', aliases: ['ml', 'milliliter'], toBase: 0.001 },
    { id: 'm3', name: 'Cubic Meter', symbol: 'm³', aliases: ['cbm'], toBase: 1000 },
    { id: 'cm3', name: 'Cubic Centimeter', symbol: 'cm³', aliases: ['cc'], toBase: 0.001 },
    { id: 'gal_us', name: 'US Gallon', symbol: 'gal', aliases: ['gallon', 'us_gallon'], toBase: 3.785411784 },
    { id: 'qt_us', name: 'US Quart', symbol: 'qt', aliases: ['quart'], toBase: 0.946352946 },
    { id: 'pt_us', name: 'US Pint', symbol: 'pt', aliases: ['pint'], toBase: 0.473176473 },
    { id: 'cup_us', name: 'US Cup', symbol: 'cup', toBase: 0.2365882365 },
    { id: 'floz_us', name: 'US Fluid Ounce', symbol: 'fl oz', aliases: ['floz'], toBase: 0.0295735295625 },
    { id: 'tbsp', name: 'Tablespoon (US)', symbol: 'tbsp', toBase: 0.01478676478125 },
    { id: 'tsp', name: 'Teaspoon (US)', symbol: 'tsp', toBase: 0.00492892159375 },
    { id: 'gal_imp', name: 'Imperial Gallon', symbol: 'imp gal', toBase: 4.54609 },
    { id: 'ft3', name: 'Cubic Foot', symbol: 'ft³', toBase: 28.316846592 },
    { id: 'in3', name: 'Cubic Inch', symbol: 'in³', toBase: 0.016387064 },
  ],
  Mass: [
    { id: 'kg', name: 'Kilogram', symbol: 'kg', aliases: ['kilogram'], toBase: 1 },
    { id: 'g', name: 'Gram', symbol: 'g', aliases: ['gram'], toBase: 0.001 },
    { id: 'mg', name: 'Milligram', symbol: 'mg', toBase: 1e-6 },
    { id: 'ug', name: 'Microgram', symbol: 'µg', toBase: 1e-9 },
    { id: 't', name: 'Metric Tonne', symbol: 't', aliases: ['tonne'], toBase: 1000 },
    { id: 'lb', name: 'Pound', symbol: 'lb', aliases: ['lbs', 'pound'], toBase: 0.45359237 },
    { id: 'oz', name: 'Ounce', symbol: 'oz', aliases: ['ounce'], toBase: 0.028349523125 },
    { id: 'st', name: 'Stone', symbol: 'st', toBase: 6.35029318 },
    { id: 'ton_us', name: 'Short Ton (US)', symbol: 'ton', toBase: 907.18474 },
  ],
  Temperature: [
    { id: 'C', name: 'Celsius', symbol: '°C', aliases: ['celsius'], toBaseFn: (v) => v, fromBaseFn: (c) => c },
    {
      id: 'F',
      name: 'Fahrenheit',
      symbol: '°F',
      aliases: ['fahrenheit'],
      toBaseFn: (f) => ((f - 32) * 5) / 9,
      fromBaseFn: (c) => (c * 9) / 5 + 32,
    },
    {
      id: 'K',
      name: 'Kelvin',
      symbol: 'K',
      aliases: ['kelvin'],
      toBaseFn: (k) => k - 273.15,
      fromBaseFn: (c) => c + 273.15,
    },
    {
      id: 'R',
      name: 'Rankine',
      symbol: '°R',
      aliases: ['rankine'],
      toBaseFn: (r) => (r * 5) / 9 - 273.15,
      fromBaseFn: (c) => ((c + 273.15) * 9) / 5,
    },
  ],
  Speed: [
    { id: 'mps', name: 'Meters per Second', symbol: 'm/s', toBase: 1 },
    { id: 'kmh', name: 'Kilometers per Hour', symbol: 'km/h', aliases: ['kph'], toBase: 1 / 3.6 },
    { id: 'mph', name: 'Miles per Hour', symbol: 'mph', toBase: 0.44704 },
    { id: 'kn', name: 'Knot', symbol: 'kn', aliases: ['knot', 'knots'], toBase: 1852 / 3600 },
    { id: 'fps', name: 'Feet per Second', symbol: 'ft/s', toBase: 0.3048 },
    { id: 'mach', name: 'Mach (ISA sea level)', symbol: 'Ma', toBase: 340.29 },
  ],
  Time: [
    { id: 's', name: 'Second', symbol: 's', aliases: ['sec', 'second'], toBase: 1 },
    { id: 'ms', name: 'Millisecond', symbol: 'ms', toBase: 0.001 },
    { id: 'us', name: 'Microsecond', symbol: 'µs', toBase: 1e-6 },
    { id: 'ns', name: 'Nanosecond', symbol: 'ns', toBase: 1e-9 },
    { id: 'min', name: 'Minute', symbol: 'min', aliases: ['minute'], toBase: 60 },
    { id: 'h', name: 'Hour', symbol: 'h', aliases: ['hr', 'hour'], toBase: 3600 },
    { id: 'd', name: 'Day', symbol: 'd', aliases: ['day'], toBase: 86400 },
    { id: 'wk', name: 'Week', symbol: 'wk', aliases: ['week'], toBase: 604800 },
    { id: 'mo', name: 'Month (avg 30.4375d)', symbol: 'mo', toBase: 2629800 },
    { id: 'yr', name: 'Year (Julian 365.25d)', symbol: 'yr', aliases: ['year'], toBase: 31557600 },
  ],
  Data: [
    { id: 'b', name: 'Bit', symbol: 'b', aliases: ['bit'], toBase: 0.125 },
    { id: 'B', name: 'Byte', symbol: 'B', aliases: ['byte'], toBase: 1 },
    { id: 'KB', name: 'Kilobyte (10^3)', symbol: 'KB', toBase: 1e3 },
    { id: 'MB', name: 'Megabyte (10^6)', symbol: 'MB', toBase: 1e6 },
    { id: 'GB', name: 'Gigabyte (10^9)', symbol: 'GB', toBase: 1e9 },
    { id: 'TB', name: 'Terabyte (10^12)', symbol: 'TB', toBase: 1e12 },
    { id: 'PB', name: 'Petabyte (10^15)', symbol: 'PB', toBase: 1e15 },
    { id: 'KiB', name: 'Kibibyte (2^10)', symbol: 'KiB', toBase: 1024 },
    { id: 'MiB', name: 'Mebibyte (2^20)', symbol: 'MiB', toBase: 1024 ** 2 },
    { id: 'GiB', name: 'Gibibyte (2^30)', symbol: 'GiB', toBase: 1024 ** 3 },
    { id: 'TiB', name: 'Tebibyte (2^40)', symbol: 'TiB', toBase: 1024 ** 4 },
  ],
  Pressure: [
    { id: 'Pa', name: 'Pascal', symbol: 'Pa', toBase: 1 },
    { id: 'kPa', name: 'Kilopascal', symbol: 'kPa', toBase: 1000 },
    { id: 'MPa', name: 'Megapascal', symbol: 'MPa', toBase: 1e6 },
    { id: 'bar', name: 'Bar', symbol: 'bar', toBase: 1e5 },
    { id: 'mbar', name: 'Millibar / hPa', symbol: 'mbar', aliases: ['hpa'], toBase: 100 },
    { id: 'atm', name: 'Standard Atmosphere', symbol: 'atm', toBase: 101325 },
    { id: 'psi', name: 'Pound per Sq Inch', symbol: 'psi', toBase: 6894.757293168361 },
    { id: 'mmHg', name: 'Millimeter of Mercury', symbol: 'mmHg', aliases: ['torr'], toBase: 133.322387415 },
  ],
  Energy: [
    { id: 'J', name: 'Joule', symbol: 'J', toBase: 1 },
    { id: 'kJ', name: 'Kilojoule', symbol: 'kJ', toBase: 1000 },
    { id: 'MJ', name: 'Megajoule', symbol: 'MJ', toBase: 1e6 },
    { id: 'cal', name: 'Calorie (thermochemical)', symbol: 'cal', toBase: 4.184 },
    { id: 'kcal', name: 'Kilocalorie (Food Cal)', symbol: 'kcal', toBase: 4184 },
    { id: 'Wh', name: 'Watt-hour', symbol: 'Wh', toBase: 3600 },
    { id: 'kWh', name: 'Kilowatt-hour', symbol: 'kWh', toBase: 3.6e6 },
    { id: 'eV', name: 'Electronvolt', symbol: 'eV', toBase: 1.602176634e-19 },
    { id: 'BTU', name: 'British Thermal Unit (IT)', symbol: 'BTU', toBase: 1055.05585262 },
    { id: 'ftlbf', name: 'Foot-pound', symbol: 'ft·lbf', toBase: 1.3558179483314 },
  ],
  Angle: [
    { id: 'deg', name: 'Degree', symbol: '°', aliases: ['degree', 'degrees'], toBase: 1 },
    { id: 'rad', name: 'Radian', symbol: 'rad', aliases: ['radian', 'radians'], toBase: 180 / Math.PI },
    { id: 'grad', name: 'Gradian', symbol: 'grad', toBase: 0.9 },
    { id: 'turn', name: 'Turn / Revolution', symbol: 'turn', aliases: ['rev'], toBase: 360 },
    { id: 'arcmin', name: 'Arcminute', symbol: "'", toBase: 1 / 60 },
    { id: 'arcsec', name: 'Arcsecond', symbol: '"', toBase: 1 / 3600 },
  ],
};

function findUnit(units: UnitDef[], query: string): UnitDef | undefined {
  const exact = units.find((u) => u.id === query || u.symbol === query);
  if (exact) return exact;
  const q = query.trim().toLowerCase();
  return units.find(
    (u) =>
      u.id.toLowerCase() === q ||
      u.symbol.toLowerCase() === q ||
      u.name.toLowerCase() === q ||
      u.aliases?.some((a) => a.toLowerCase() === q)
  );
}

function convertUnit(value: number, from: UnitDef, to: UnitDef): number {
  if (from.id === to.id) return value;
  const baseVal = from.toBaseFn ? from.toBaseFn(value) : value * (from.toBase ?? 1);
  return to.fromBaseFn ? to.fromBaseFn(baseVal) : baseVal / (to.toBase ?? 1);
}

function roundMoney(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

export function registerUtilityTools(server: McpServer): void {
  server.registerTool(
    'unit_convert',
    {
      title: 'Unit Converter (11 Categories)',
      description:
        'Convert values across 11 unit categories: Length, Area, Volume, Mass, Temperature, Speed, Time, Data, Pressure, Energy, Angle.',
      inputSchema: {
        category: z
          .enum([
            'Length',
            'Area',
            'Volume',
            'Mass',
            'Temperature',
            'Speed',
            'Time',
            'Data',
            'Pressure',
            'Energy',
            'Angle',
          ])
          .describe('Unit category.'),
        value: z.number().finite().describe('Numeric value to convert.'),
        from: z.string().describe('Source unit ID, symbol, or name (e.g. "km", "C", "GiB", "psi").'),
        to: z.string().optional().describe('Target unit ID, symbol, or name. Omit to convert to every unit in the category.'),
      },
      annotations: getToolAnnotations('unit_convert'),
    },
    async ({ category, value, from, to }) => {
      const units = UNIT_CATALOG[category];
      const fromUnit = findUnit(units, from);
      if (!fromUnit) {
        return fail(`Unknown unit "${from}" in category ${category}.`, {
          availableUnits: units.map((u) => ({ id: u.id, symbol: u.symbol, name: u.name })),
        });
      }

      if (to !== undefined) {
        const toUnit = findUnit(units, to);
        if (!toUnit) {
          return fail(`Unknown target unit "${to}" in category ${category}.`, {
            availableUnits: units.map((u) => ({ id: u.id, symbol: u.symbol, name: u.name })),
          });
        }
        const converted = convertUnit(value, fromUnit, toUnit);
        return ok({
          category,
          input: { value, unit: fromUnit.id, symbol: fromUnit.symbol },
          output: { value: converted, unit: toUnit.id, symbol: toUnit.symbol, name: toUnit.name },
        });
      }

      const conversions = units.map((u) => ({
        unit: u.id,
        name: u.name,
        symbol: u.symbol,
        value: convertUnit(value, fromUnit, u),
      }));
      return ok({
        category,
        input: { value, unit: fromUnit.id, symbol: fromUnit.symbol },
        conversions,
      });
    }
  );

  server.registerTool(
    'finance_calculate',
    {
      title: 'Finance & Business Calculator',
      description:
        'Compute compound interest, loan EMI, ROI, profit margin, CAGR, percentage change, and freelance hourly/day rates.',
      inputSchema: {
        mode: z
          .enum([
            'compound_interest',
            'loan_emi',
            'roi',
            'profit_margin',
            'cagr',
            'percentage_change',
            'freelance_rate',
          ])
          .describe('Financial calculation mode.'),
        principal: z.number().optional().describe('Initial principal / loan amount (compound_interest, loan_emi).'),
        annualRatePercent: z.number().optional().describe('Annual interest rate in percent, e.g. 7.5 (compound_interest, loan_emi).'),
        years: z.number().optional().describe('Duration in years (compound_interest, loan_emi, cagr).'),
        months: z.number().optional().describe('Alternative loan duration in months (loan_emi).'),
        compoundsPerYear: z.number().int().positive().default(12).describe('Compounding frequency per year (default 12).'),
        monthlyContribution: z.number().default(0).describe('Optional recurring monthly contribution (compound_interest).'),
        initialInvestment: z.number().optional().describe('Initial cost/investment (roi).'),
        finalValue: z.number().optional().describe('Final return/value (roi).'),
        cost: z.number().optional().describe('Unit or total cost (profit_margin).'),
        revenue: z.number().optional().describe('Selling price or total revenue (profit_margin).'),
        startValue: z.number().optional().describe('Starting value (cagr).'),
        endValue: z.number().optional().describe('Ending value (cagr).'),
        fromValue: z.number().optional().describe('Baseline value (percentage_change).'),
        toValue: z.number().optional().describe('New value (percentage_change).'),
        targetAnnualIncome: z.number().optional().describe('Desired net annual take-home income (freelance_rate).'),
        annualExpenses: z.number().default(0).describe('Annual overhead expenses (freelance_rate).'),
        taxRatePercent: z.number().min(0).max(99).default(25).describe('Estimated effective tax rate % (freelance_rate, default 25).'),
        billableHoursPerWeek: z.number().positive().default(25).describe('Billable hours per week (freelance_rate, default 25).'),
        weeksPerYear: z.number().positive().default(48).describe('Working weeks per year (freelance_rate, default 48).'),
      },
      annotations: getToolAnnotations('finance_calculate'),
    },
    async (args) => {
      switch (args.mode) {
        case 'compound_interest': {
          const P = args.principal;
          const rPct = args.annualRatePercent;
          const t = args.years;
          if (P === undefined || rPct === undefined || t === undefined) {
            return fail('compound_interest requires principal, annualRatePercent, and years.');
          }
          if (t < 0) return fail('years must be non-negative.');
          const r = rPct / 100;
          const n = args.compoundsPerYear;
          const pmt = args.monthlyContribution;
          const compoundFactor = Math.pow(1 + r / n, n * t);
          const principalFV = P * compoundFactor;
          // Monthly contributions compounded at effective monthly rate
          const totalMonths = Math.round(t * 12);
          const monthlyRate = Math.pow(1 + r / n, n / 12) - 1;
          const contribFV =
            pmt === 0
              ? 0
              : monthlyRate === 0
              ? pmt * totalMonths
              : pmt * ((Math.pow(1 + monthlyRate, totalMonths) - 1) / monthlyRate);
          const futureValue = principalFV + contribFV;
          const totalContributed = P + pmt * totalMonths;
          const totalInterest = futureValue - totalContributed;
          return ok({
            mode: args.mode,
            futureValue: roundMoney(futureValue),
            totalContributed: roundMoney(totalContributed),
            totalInterest: roundMoney(totalInterest),
            effectiveAnnualRatePercent: Number(((Math.pow(1 + r / n, n) - 1) * 100).toFixed(4)),
          });
        }
        case 'loan_emi': {
          const P = args.principal;
          const rPct = args.annualRatePercent;
          const nMonths = args.months ?? (args.years !== undefined ? Math.round(args.years * 12) : undefined);
          if (P === undefined || rPct === undefined || nMonths === undefined || nMonths <= 0) {
            return fail('loan_emi requires principal, annualRatePercent, and positive years or months.');
          }
          const monthlyRate = rPct / 100 / 12;
          const emi =
            monthlyRate === 0
              ? P / nMonths
              : (P * monthlyRate * Math.pow(1 + monthlyRate, nMonths)) /
                (Math.pow(1 + monthlyRate, nMonths) - 1);
          const totalPayment = emi * nMonths;
          const totalInterest = totalPayment - P;
          return ok({
            mode: args.mode,
            principal: roundMoney(P),
            months: nMonths,
            monthlyPayment: roundMoney(emi),
            totalPayment: roundMoney(totalPayment),
            totalInterest: roundMoney(totalInterest),
          });
        }
        case 'roi': {
          if (args.initialInvestment === undefined || args.finalValue === undefined) {
            return fail('roi requires initialInvestment and finalValue.');
          }
          if (args.initialInvestment === 0) return fail('initialInvestment cannot be 0.');
          const netProfit = args.finalValue - args.initialInvestment;
          const roiPercent = (netProfit / args.initialInvestment) * 100;
          return ok({
            mode: args.mode,
            initialInvestment: roundMoney(args.initialInvestment),
            finalValue: roundMoney(args.finalValue),
            netProfit: roundMoney(netProfit),
            roiPercent: Number(roiPercent.toFixed(4)),
          });
        }
        case 'profit_margin': {
          if (args.cost === undefined || args.revenue === undefined) {
            return fail('profit_margin requires cost and revenue.');
          }
          if (args.revenue === 0) return fail('revenue cannot be 0.');
          const grossProfit = args.revenue - args.cost;
          const marginPercent = (grossProfit / args.revenue) * 100;
          const markupPercent = args.cost !== 0 ? (grossProfit / args.cost) * 100 : null;
          return ok({
            mode: args.mode,
            cost: roundMoney(args.cost),
            revenue: roundMoney(args.revenue),
            grossProfit: roundMoney(grossProfit),
            marginPercent: Number(marginPercent.toFixed(4)),
            ...(markupPercent !== null ? { markupPercent: Number(markupPercent.toFixed(4)) } : {}),
          });
        }
        case 'cagr': {
          if (args.startValue === undefined || args.endValue === undefined || args.years === undefined) {
            return fail('cagr requires startValue, endValue, and years.');
          }
          if (args.startValue <= 0 || args.endValue <= 0 || args.years <= 0) {
            return fail('startValue, endValue, and years must all be > 0.');
          }
          const cagr = (Math.pow(args.endValue / args.startValue, 1 / args.years) - 1) * 100;
          return ok({
            mode: args.mode,
            startValue: args.startValue,
            endValue: args.endValue,
            years: args.years,
            cagrPercent: Number(cagr.toFixed(4)),
            totalGrowthPercent: Number((((args.endValue - args.startValue) / args.startValue) * 100).toFixed(4)),
          });
        }
        case 'percentage_change': {
          if (args.fromValue === undefined || args.toValue === undefined) {
            return fail('percentage_change requires fromValue and toValue.');
          }
          if (args.fromValue === 0) return fail('fromValue cannot be 0.');
          const difference = args.toValue - args.fromValue;
          const changePercent = (difference / Math.abs(args.fromValue)) * 100;
          return ok({
            mode: args.mode,
            fromValue: args.fromValue,
            toValue: args.toValue,
            difference,
            changePercent: Number(changePercent.toFixed(4)),
          });
        }
        case 'freelance_rate': {
          if (args.targetAnnualIncome === undefined) {
            return fail('freelance_rate requires targetAnnualIncome.');
          }
          const taxMult = 1 - args.taxRatePercent / 100;
          const grossAnnualTarget = args.targetAnnualIncome / taxMult + args.annualExpenses;
          const annualBillableHours = args.billableHoursPerWeek * args.weeksPerYear;
          const hourlyRate = grossAnnualTarget / annualBillableHours;
          return ok({
            mode: args.mode,
            targetNetAnnualIncome: roundMoney(args.targetAnnualIncome),
            grossAnnualRevenueNeeded: roundMoney(grossAnnualTarget),
            annualBillableHours,
            hourlyRate: roundMoney(hourlyRate),
            dayRate8h: roundMoney(hourlyRate * 8),
            weeklyRate: roundMoney(hourlyRate * args.billableHoursPerWeek),
            monthlyRate: roundMoney(grossAnnualTarget / 12),
          });
        }
      }
    }
  );

  server.registerTool(
    'qr_generate',
    {
      title: 'QR Code Generator',
      description: 'Generate a QR code as SVG markup, PNG Data URL, or UTF-8 ASCII art from text, URLs, Wi-Fi credentials, or vCard data.',
      inputSchema: {
        content: z.string().optional().describe('Raw text or URL to encode (required unless wifi/vcard fields are used).'),
        type: z.enum(['text', 'url', 'wifi', 'vcard']).default('text').describe('QR payload preset (default "text").'),
        format: z.enum(['svg', 'png_data_url', 'utf8']).default('svg').describe('Output format (default "svg").'),
        errorCorrectionLevel: z.enum(['L', 'M', 'Q', 'H']).default('M').describe('QR error correction level (default "M").'),
        width: z.number().int().min(64).max(2048).default(256).describe('Pixel width for PNG Data URL (default 256).'),
        margin: z.number().int().min(0).max(16).default(2).describe('Quiet zone margin in modules (default 2).'),
        wifi: z
          .object({
            ssid: z.string(),
            password: z.string().optional(),
            encryption: z.enum(['WPA', 'WEP', 'nopass']).default('WPA'),
            hidden: z.boolean().default(false),
          })
          .optional()
          .describe('Wi-Fi network credentials when type="wifi".'),
        vcard: z
          .object({
            fullName: z.string(),
            phone: z.string().optional(),
            email: z.string().optional(),
            org: z.string().optional(),
            url: z.string().optional(),
          })
          .optional()
          .describe('Contact fields when type="vcard".'),
      },
      annotations: getToolAnnotations('qr_generate'),
    },
    async ({ content, type, format, errorCorrectionLevel, width, margin, wifi, vcard }) => {
      let payload = content ?? '';
      if (type === 'wifi') {
        if (!wifi) return fail('Parameter "wifi" object is required when type="wifi".');
        const esc = (s: string) => s.replace(/([\\;,:"])/g, '\\$1');
        payload = `WIFI:T:${wifi.encryption};S:${esc(wifi.ssid)};P:${esc(wifi.password ?? '')};H:${wifi.hidden ? 'true' : 'false'};;`;
      } else if (type === 'vcard') {
        if (!vcard) return fail('Parameter "vcard" object is required when type="vcard".');
        const lines = [
          'BEGIN:VCARD',
          'VERSION:3.0',
          `FN:${vcard.fullName}`,
          ...(vcard.org ? [`ORG:${vcard.org}`] : []),
          ...(vcard.phone ? [`TEL:${vcard.phone}`] : []),
          ...(vcard.email ? [`EMAIL:${vcard.email}`] : []),
          ...(vcard.url ? [`URL:${vcard.url}`] : []),
          'END:VCARD',
        ];
        payload = lines.join('\n');
      }

      if (!payload) return fail('QR content cannot be empty.');

      try {
        if (format === 'svg') {
          const svg = await QRCode.toString(payload, {
            type: 'svg',
            errorCorrectionLevel,
            margin,
          });
          return ok({ format, type, payloadLength: payload.length, svg });
        }
        if (format === 'utf8') {
          const utf8 = await QRCode.toString(payload, {
            type: 'utf8',
            errorCorrectionLevel,
            margin,
          });
          return ok({ format, type, payloadLength: payload.length, utf8 });
        }
        try {
          const dataUrl = await QRCode.toDataURL(payload, {
            errorCorrectionLevel,
            width,
            margin,
          });
          return ok({ format, type, payloadLength: payload.length, dataUrl });
        } catch (pngErr) {
          const msg = pngErr instanceof Error ? pngErr.message : '';
          if (msg.includes('canvas')) {
            return fail(
              'png_data_url is unavailable in canvas-less edge runtimes; use format="svg" or format="utf8", or run locally via npx @qiwihui/jellytools-mcp.'
            );
          }
          throw pngErr;
        }
      } catch (err) {
        return fail(err instanceof Error ? err.message : 'Failed to generate QR code.');
      }
    }
  );
}
