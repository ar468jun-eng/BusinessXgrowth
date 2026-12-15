import heroOperationsImg from '../assets/images/hero_operations_hub_1796793779082.jpg';
import workforceSoftwareImg from '../assets/images/workforce_software_preview_1796793781116.jpg';
import backofficeInvoiceImg from '../assets/images/backoffice_invoice_desk_1796793785004.jpg';
import retailInventoryImg from '../assets/images/retail_inventory_ops_1796793783514.jpg';
import digitalStudioImg from '../assets/images/digital_solutions_studio_1796793781155.jpg';

export const PUBLIC_IMAGES = {
  hero: heroOperationsImg,
  workforce: workforceSoftwareImg,
  backoffice: backofficeInvoiceImg,
  retail: retailInventoryImg,
  digital: digitalStudioImg,
};

export interface SoftwareFeatureGroup {
  id: string;
  number: string;
  title: string;
  summary: string;
  items: {
    name: string;
    detail: string;
  }[];
}

export const SOFTWARE_FEATURE_GROUPS: SoftwareFeatureGroup[] = [
  {
    id: 'employee-directory',
    number: '01',
    title: 'Employee Onboarding, Roles & Access',
    summary: 'Structured onboarding for owners and staff with role isolation, temporary PIN issuance, and secure self-service activation.',
    items: [
      { name: 'Employee Registration', detail: 'Add employees with department, role, wage structure, and contact details under your unique Business Code.' },
      { name: 'Employee Roles & PINs', detail: 'Assign clear roles and issue 4-digit PINs for simple mobile sign-in alongside optional WebAuthn biometric login.' },
      { name: 'Account Activation & Password Reset', detail: 'Guided account activation with mandatory temporary-PIN replacement and self-service password reset flows.' },
      { name: 'Owner & Employee Dashboards', detail: 'Dedicated workspaces separating business administration from employee self-service attendance, messages, and wage slips.' },
    ],
  },
  {
    id: 'attendance-leave',
    number: '02',
    title: 'Attendance, Calendar Views & Leave Control',
    summary: 'Replace paper attendance notebooks with daily check-in tracking, visual calendars, geofence verification, and approval workflows.',
    items: [
      { name: 'Daily Attendance Tracking', detail: 'Record Present, Absent, Half Day, Overtime, and Leave entries with optional workplace geofence checks.' },
      { name: 'Interactive Calendar Views', detail: 'Review monthly attendance patterns per employee or across your entire team with visual weekly working-hours summaries.' },
      { name: 'Leave Management & Corrections', detail: 'Receive structured employee leave applications and attendance correction requests with clear owner approval trails.' },
      { name: 'Internal Team Messaging', detail: 'Built-in employee-to-employee and owner-visible chat to coordinate shifts and daily operations in one place.' },
    ],
  },
  {
    id: 'wages-deductions',
    number: '03',
    title: 'Daily & Monthly Wage Calculations',
    summary: 'Consistent, transparent wage computation tied directly to verified attendance records and recorded cash advances.',
    items: [
      { name: 'Daily Wage Calculations', detail: 'Automatic payout totals based on daily attendance logs, approved overtime hours, and configured daily rates.' },
      { name: 'Monthly Wage Calculations', detail: 'Working-day pro-rata calculations respecting weekly off schedules, half-day rules, and paid or unpaid leave settings.' },
      { name: 'Advance Deductions & Bonuses', detail: 'Track cash advances, bonuses, and payment settlements with clear running balances and deduction summaries.' },
      { name: 'Immutable Monthly Wage Snapshots', detail: 'Lock finalized monthly payout summaries so historical payroll registers remain consistent for review.' },
    ],
  },
  {
    id: 'registers-backups',
    number: '04',
    title: 'Employee Registers, Reports & Cloud Backups',
    summary: 'Keep operational records exportable, backed up in the cloud, and accessible across desktop browsers, mobile web, and PWA.',
    items: [
      { name: 'Employee Registers', detail: 'Maintain organized digital staff registers with attendance histories, active status, and salary configurations.' },
      { name: 'Exportable Reports', detail: 'Download structured Excel attendance and wage sheets for internal review or handoff to your accountant.' },
      { name: 'Cloud Sync & Backups', detail: 'Synchronize workspace records securely to the cloud so owners can access current data across devices.' },
      { name: 'Installable Mobile PWA', detail: 'Install directly onto Android and iOS home screens for fast daily attendance and wage checks.' },
    ],
  },
];

export interface BusinessServiceItem {
  slug: string;
  code: string;
  number: string;
  category: 'Remote Business Support' | 'Digital Solutions';
  name: string;
  shortTitle: string;
  tagline: string;
  summary: string;
  image: string;
  imageAlt: string;
  deliverables: string[];
  workflowSteps: { step: string; detail: string }[];
  limitationsNote: string;
  seoTitle: string;
  seoDescription: string;
  seoKeywords: string[];
}

export const BUSINESS_SERVICES: BusinessServiceItem[] = [
  {
    slug: 'invoice-processing',
    code: 'invoice_processing',
    number: '01',
    category: 'Remote Business Support',
    name: 'Invoice Processing & Accounts Administration',
    shortTitle: 'Invoice Processing',
    tagline: 'Structured supplier invoice entry, expense categorization, and statement reconciliation support.',
    summary: 'Reduce administrative backlog by delegating routine supplier invoice data entry, purchase order matching, bill tracking, and monthly summary preparation to a structured remote support team.',
    image: PUBLIC_IMAGES.backoffice,
    imageAlt: 'Organized remote invoice administration and records desk',
    deliverables: [
      'Supplier invoice entry into your designated accounting or spreadsheet system',
      'Purchase order matching against supplier bills and delivery notes',
      'Expense categorization aligned with your existing chart of accounts',
      'Accounts payable tracking and upcoming due-date schedules',
      'Accounts receivable tracking and overdue invoice reminders preparation',
      'Supplier statement reconciliation support and discrepancy logging',
      'Monthly administrative invoice and expense summaries',
    ],
    workflowSteps: [
      { step: 'Document Handover', detail: 'Share supplier invoices, delivery notes, and statements via your preferred secure folder or designated email workflow.' },
      { step: 'Entry & Verification', detail: 'Our administrative team captures line items, checks totals against purchase orders, and flags missing documents or variances.' },
      { step: 'Structured Reporting', detail: 'Receive organized weekly or monthly payable/receivable summaries ready for owner approval or handover to your licensed accountant.' },
    ],
    limitationsNote: 'Important Scope Clarification: Business & Wages provides administrative invoice processing and back-office record organization support only. We do not provide licensed public accounting, statutory auditing, legal representation, or formal tax advisory services. Final financial sign-off and regulatory filings remain the responsibility of the client and their licensed accountant or tax advisor.',
    seoTitle: 'Invoice Processing & Accounts Administration Support | Business & Wages',
    seoDescription: 'Remote invoice processing, supplier bill entry, purchase order matching, and accounts payable/receivable administrative support for international businesses.',
    seoKeywords: ['invoice processing services', 'remote business support', 'back office support', 'accounts administration'],
  },
  {
    slug: 'inventory-management',
    code: 'inventory_management',
    number: '02',
    category: 'Remote Business Support',
    name: 'Inventory & Product Management',
    shortTitle: 'Inventory Management',
    tagline: 'Accurate SKU catalogs, vendor price updates, and stock discrepancy reporting across POS and e-commerce.',
    summary: 'Keep multi-SKU retail, wholesale, and online catalogs clean and current. We maintain product sheets, process supplier price updates, track stock variances, and prepare timely reorder sheets.',
    image: PUBLIC_IMAGES.retail,
    imageAlt: 'Organized retail and wholesale inventory counter with barcode scanner and tablet',
    deliverables: [
      'SKU creation, standardization, and category organization',
      'Product catalog updates across retail POS and online store listings',
      'Supplier and vendor price-list updates and margin checks',
      'Stock movement log maintenance and inventory register hygiene',
      'Discrepancy reporting comparing physical counts against system records',
      'Reorder threshold tracking and replenishment sheet preparation',
      'POS and e-commerce product data synchronization support',
    ],
    workflowSteps: [
      { step: 'Catalog Audit', detail: 'We review your existing SKU naming conventions, vendor price files, and POS or storefront product exports.' },
      { step: 'Ongoing Updates', detail: 'New arrivals, cost changes, discontinued items, and promotional pricing updates are entered accurately on your schedule.' },
      { step: 'Stock & Reorder Insights', detail: 'Receive regular variance logs and low-stock reorder lists so purchasing decisions stay ahead of stockouts.' },
    ],
    limitationsNote: 'Business & Wages provides remote inventory data administration and reporting support based on client-supplied counts, vendor sheets, and system exports. Physical warehouse counting and regulatory stock compliance remain under client operational control.',
    seoTitle: 'Inventory Management & Product Catalog Support | Business & Wages',
    seoDescription: 'Outsourced inventory data management, SKU creation, supplier price updates, discrepancy reporting, and POS product catalog support.',
    seoKeywords: ['inventory management support', 'product catalog management', 'retail back office support', 'POS data updates'],
  },
  {
    slug: 'virtual-assistant-back-office',
    code: 'virtual_assistant',
    number: '03',
    category: 'Remote Business Support',
    name: 'Virtual Assistant & Back-Office Support',
    shortTitle: 'Virtual Assistant & Back-Office',
    tagline: 'Dependable daily administrative execution for email, scheduling, vendor coordination, and documentation.',
    summary: 'Free business owners and store managers from repetitive administrative work with structured remote back-office assistance tailored to your daily operating rhythm.',
    image: PUBLIC_IMAGES.workforce,
    imageAlt: 'Remote operations specialist working on business administration tasks at a desk',
    deliverables: [
      'Structured inbox triage, message sorting, and routine email administration',
      'Calendar coordination, appointment booking, and reminder tracking',
      'Supplier follow-ups, quote collection, and vendor communication logs',
      'Digital document filing, folder structuring, and record formatting',
      'Routine operational data entry and recurring checklist updates',
      'Daily and weekly administrative activity summaries for management',
    ],
    workflowSteps: [
      { step: 'Scope & SOP Alignment', detail: 'Define recurring administrative tasks, approval thresholds, communication tone, and handover schedules.' },
      { step: 'Daily Execution', detail: 'Assigned administrative support executes documented workflows consistently with clear escalation rules.' },
      { step: 'Activity Visibility', detail: 'Track completed administrative tasks and open follow-ups through regular concise status summaries.' },
    ],
    limitationsNote: 'Virtual assistant services cover administrative coordination and documented operational tasks only. We do not enter into legal commitments, authorize financial transfers, or act as a licensed legal or financial representative on your behalf.',
    seoTitle: 'Virtual Assistant & Back-Office Support Services | Business & Wages',
    seoDescription: 'Structured remote virtual assistant and back-office support for email administration, scheduling, vendor coordination, and routine data entry.',
    seoKeywords: ['virtual assistant services', 'back office support', 'remote business support', 'outsourced administration'],
  },
  {
    slug: 'data-management-reporting',
    code: 'data_management',
    number: '04',
    category: 'Remote Business Support',
    name: 'Data Management & Reporting',
    shortTitle: 'Data Management & Reporting',
    tagline: 'Clean spreadsheets, reliable operational summaries, and repeatable weekly and monthly management reports.',
    summary: 'Turn scattered POS exports, supplier sheets, and operational logs into clean, structured spreadsheets and readable management summaries you can act on.',
    image: PUBLIC_IMAGES.hero,
    imageAlt: 'Modern business operations office workspace for data analysis and reporting',
    deliverables: [
      'Spreadsheet cleaning, deduplication, and consistent formatting',
      'Custom Excel and Google Sheets templates with structured formulas',
      'Weekly sales, expense, and operational performance summaries',
      'Monthly consolidated management reporting packs',
      'Customer and vendor contact database organization and maintenance',
      'Standardized CSV preparation for software imports and migrations',
    ],
    workflowSteps: [
      { step: 'Source Mapping', detail: 'Identify your recurring exports—POS reports, supplier logs, order sheets, or attendance summaries.' },
      { step: 'Cleaning & Structuring', detail: 'Normalize date formats, categories, SKUs, and totals while flagging missing or inconsistent entries.' },
      { step: 'Scheduled Delivery', detail: 'Deliver consistent weekly or monthly reports in clean spreadsheet or PDF formats.' },
    ],
    limitationsNote: 'Reporting outputs reflect the accuracy and completeness of source files provided by the client. Business & Wages does not certify financial statements or provide statutory audit opinions.',
    seoTitle: 'Data Management, Spreadsheet Cleanup & Business Reporting | Business & Wages',
    seoDescription: 'Outsourced data cleaning, spreadsheet preparation, database organization, and weekly or monthly operational reporting for growing businesses.',
    seoKeywords: ['data management reporting', 'spreadsheet cleanup', 'remote business support', 'monthly operational reports'],
  },
  {
    slug: 'website-software-solutions',
    code: 'website_software',
    number: '05',
    category: 'Digital Solutions',
    name: 'Website & Software Solutions',
    shortTitle: 'Website & Software Solutions',
    tagline: 'Fast, responsive business websites, e-commerce storefronts, and practical internal workflow tools.',
    summary: 'Build a credible digital foundation with clean, mobile-first business websites, online storefronts, booking systems, and custom web applications designed around real operational workflows.',
    image: PUBLIC_IMAGES.digital,
    imageAlt: 'Modern web development and software engineering studio workspace',
    deliverables: [
      'Responsive corporate and small-business website design and development',
      'E-commerce storefront setup, catalog structuring, and checkout integration',
      'Custom web applications and internal operational dashboards',
      'Appointment booking, enquiry capture, and quote-request systems',
      'Ongoing website maintenance, content updates, and performance optimization',
      'Mobile responsiveness and technical accessibility improvements',
    ],
    workflowSteps: [
      { step: 'Requirements & Scope', detail: 'Clarify your business goals, target audience, page structure, integrations, and timeline in a written quotation.' },
      { step: 'Design & Build', detail: 'Develop clean, mobile-responsive interfaces and tested backend workflows using modern web standards.' },
      { step: 'Launch & Maintenance', detail: 'Deploy cleanly with performance checks and optional ongoing maintenance for updates and improvements.' },
    ],
    limitationsNote: 'All website and software engagements are scoped via written custom quotation specifying deliverables, timelines, third-party hosting or licensing costs, and support boundaries.',
    seoTitle: 'Website Development & Custom Software Solutions | Business & Wages',
    seoDescription: 'Business websites, e-commerce stores, booking systems, custom web applications, and ongoing website maintenance tailored for growing businesses.',
    seoKeywords: ['website development for small business', 'custom web applications', 'ecommerce website setup', 'website maintenance'],
  },
  {
    slug: 'digital-marketing-seo',
    code: 'digital_marketing_seo',
    number: '06',
    category: 'Digital Solutions',
    name: 'Digital Marketing & SEO',
    shortTitle: 'Digital Marketing & SEO',
    tagline: 'Practical search optimization, local visibility, and structured campaign management without unrealistic promises.',
    summary: 'Strengthen how customers discover your business online through disciplined on-page SEO, local search optimization, Google Business Profile care, and measurable content and campaign support.',
    image: PUBLIC_IMAGES.digital,
    imageAlt: 'Digital marketing strategy and technical SEO workstation',
    deliverables: [
      'Technical and on-page search engine optimization (titles, metadata, structure, speed)',
      'Local SEO and Google Business Profile optimization and upkeep',
      'Keyword research and structured service or landing page content optimization',
      'Social media page administration and consistent content scheduling',
      'Paid advertising campaign setup and administrative monitoring (ad spend billed directly by platform)',
      'Clear monthly visibility and traffic performance summaries',
    ],
    workflowSteps: [
      { step: 'Baseline Audit', detail: 'Review current search visibility, site structure, local listings, and priority customer search terms.' },
      { step: 'Structured Execution', detail: 'Implement technical SEO improvements, optimize key pages, and manage agreed local or social activities.' },
      { step: 'Transparent Reporting', detail: 'Share straightforward monthly summaries of completed work, search impressions, and next-step priorities.' },
    ],
    limitationsNote: 'Search engine rankings and ad platform performance depend on market competition and third-party algorithms. Business & Wages does not make artificial ranking guarantees or promise fixed revenue outcomes.',
    seoTitle: 'Digital Marketing & Local SEO Services | Business & Wages',
    seoDescription: 'Disciplined on-page SEO, local search visibility, Google Business Profile optimization, and digital marketing support for small and medium businesses.',
    seoKeywords: ['digital marketing and SEO', 'local SEO services', 'Google Business Profile optimization', 'small business SEO'],
  },
  {
    slug: 'ecommerce-order-support',
    code: 'ecommerce_order_support',
    number: '07',
    category: 'Digital Solutions',
    name: 'E-Commerce & Order Processing Support',
    shortTitle: 'E-Commerce & Order Support',
    tagline: 'Consistent product listing care, daily order administration, and customer support coordination.',
    summary: 'Keep your online store running smoothly every day with reliable catalog listing management, order status coordination, return tracking, and responsive customer enquiry support.',
    image: PUBLIC_IMAGES.retail,
    imageAlt: 'E-commerce inventory organization and order fulfillment desk',
    deliverables: [
      'Product listing creation, attributes, imagery organization, and description formatting',
      'Catalog pricing, bundle, and seasonal promotion updates',
      'Daily order monitoring, status updates, and fulfillment coordination logs',
      'Customer email and chat enquiry handling using your approved response guidelines',
      'Return, replacement, and refund administrative workflow tracking',
      'Marketplace and storefront catalog consistency checks',
    ],
    workflowSteps: [
      { step: 'Storefront Onboarding', detail: 'Align on your storefront platform, product taxonomy, shipping policies, and customer response scripts.' },
      { step: 'Daily Operations Support', detail: 'Process catalog updates, flag order exceptions, track returns, and respond to routine customer queries.' },
      { step: 'Operations Review', detail: 'Deliver recurring summaries of order exceptions, common customer questions, and catalog updates.' },
    ],
    limitationsNote: 'E-commerce support covers digital catalog administration and remote order coordination. Physical warehousing, carrier shipping, and payment merchant underwriting remain managed through the client’s chosen fulfillment and payment providers.',
    seoTitle: 'E-Commerce Catalog & Order Processing Support | Business & Wages',
    seoDescription: 'Remote e-commerce product listing management, catalog updates, order administration, return tracking, and customer support coordination.',
    seoKeywords: ['ecommerce order processing support', 'product listing management', 'online store back office', 'remote business support'],
  },
];

export interface IndustryItem {
  slug: string;
  number: string;
  name: string;
  shortSummary: string;
  overview: string;
  image: string;
  challenges: string[];
  softwareSupport: string[];
  serviceSupport: string[];
  recommendedServiceSlugs: string[];
  scopeNote: string;
  seoTitle: string;
  seoDescription: string;
}

export const INDUSTRIES: IndustryItem[] = [
  {
    slug: 'liquor-wine-retailers',
    number: '01',
    name: 'Liquor & Wine Retailers',
    shortSummary: 'Shift scheduling, high-SKU vendor invoice administration, and catalog updates for beverage retailers.',
    overview: 'Independent liquor stores and specialty wine merchants manage rotating shift staff alongside thousands of bottles, frequent distributor invoices, and changing seasonal pricing. Business & Wages pairs straightforward attendance and wage software with remote invoice and inventory data administration.',
    image: PUBLIC_IMAGES.retail,
    challenges: [
      'High volume of weekly distributor invoices with case deals, splits, and credit notes',
      'Large SKU catalogs requiring frequent POS cost and retail price updates',
      'Evening and weekend staff rosters with mixed daily and monthly wage structures',
      'Tracking stock discrepancies between delivery sheets and POS inventory',
    ],
    softwareSupport: [
      'Simple PIN and biometric mobile attendance for counter and stockroom shifts',
      'Automated daily and monthly wage calculations with advance deduction tracking',
      'Leave approvals and shift communication visible to store owners across locations',
    ],
    serviceSupport: [
      'Supplier invoice entry and distributor statement reconciliation support',
      'SKU catalog maintenance, vendor cost updates, and POS spreadsheet preparation',
      'Weekly sales and inventory discrepancy summary reports',
    ],
    recommendedServiceSlugs: ['invoice-processing', 'inventory-management', 'data-management-reporting'],
    scopeNote: 'Business & Wages provides workforce software and administrative back-office support only. Liquor licensing, age-verification compliance, excise filings, and statutory alcohol regulations remain solely the responsibility of the licensed retailer.',
    seoTitle: 'Operations Software & Back-Office Support for Liquor & Wine Retailers | Business & Wages',
    seoDescription: 'Employee attendance, wage management, distributor invoice processing, and SKU inventory administration tailored for liquor and wine retailers.',
  },
  {
    slug: 'convenience-stores',
    number: '02',
    name: 'Convenience Stores',
    shortSummary: 'Multi-shift attendance tracking and vendor bill administration for busy extended-hour stores.',
    overview: 'Convenience stores operate long daily hours with frequent supplier deliveries and lean on-site management. Our platform simplifies daily staff attendance and wage tracking while our remote support team keeps supplier invoices and vendor price updates organized.',
    image: PUBLIC_IMAGES.retail,
    challenges: [
      'Early-morning, late-night, and weekend shift handovers across part-time and full-time staff',
      'Frequent small-batch vendor deliveries creating stacks of unentered paper invoices',
      'Tracking staff cash advances and overtime hours accurately before payday',
      'Maintaining current shelf and POS pricing across fast-moving everyday goods',
    ],
    softwareSupport: [
      'Fast mobile attendance logging with optional workplace geofence verification',
      'Clear overtime, half-day, and cash-advance deductions inside monthly wage sheets',
      'Multi-device cloud access for owners overseeing one or multiple store locations',
    ],
    serviceSupport: [
      'Routine vendor invoice entry and monthly payable summaries',
      'POS price-file updates and reorder sheet preparation',
      'Weekly administrative summaries of vendor bills and store operating metrics',
    ],
    recommendedServiceSlugs: ['invoice-processing', 'inventory-management', 'virtual-assistant-back-office'],
    scopeNote: 'All administrative services operate on client-supplied documents and systems. Local retail licensing, point-of-sale tax configuration, and labor law compliance remain under client management.',
    seoTitle: 'Workforce Software & Back-Office Support for Convenience Stores | Business & Wages',
    seoDescription: 'Track multi-shift convenience store attendance and wages while delegating supplier invoice entry and POS product updates.',
  },
  {
    slug: 'grocery-stores',
    number: '03',
    name: 'Grocery Stores',
    shortSummary: 'Workforce registers, supplier billing administration, and broad product catalog upkeep for grocers.',
    overview: 'Independent grocers and neighborhood supermarkets coordinate cashiers, stockers, and delivery staff alongside constant supplier price fluctuations. Business & Wages streamlines workforce administration and supports back-office catalog and invoice accuracy.',
    image: PUBLIC_IMAGES.retail,
    challenges: [
      'Managing diverse staff departments with different wage types and weekly off schedules',
      'Frequent fresh-produce and packaged-goods supplier cost updates',
      'High-volume weekly supplier bills requiring careful matching against delivery notes',
      'Keeping local store websites and online grocery catalogs current',
    ],
    softwareSupport: [
      'Department-based employee registers with individualized weekly off configurations',
      'Automated working-day wage calculations and exportable Excel payroll registers',
      'Built-in staff messaging and leave request approvals',
    ],
    serviceSupport: [
      'Supplier invoice entry, purchase order matching, and statement checks',
      'SKU catalog maintenance, price updates, and stock discrepancy reporting',
      'Local SEO, Google Business Profile upkeep, and online grocery catalog support',
    ],
    recommendedServiceSlugs: ['inventory-management', 'invoice-processing', 'digital-marketing-seo'],
    scopeNote: 'Services cover software and administrative data support only; food safety compliance, local permits, and statutory tax filings remain managed by the business owner and their licensed advisors.',
    seoTitle: 'Employee Management & Inventory Support for Grocery Stores | Business & Wages',
    seoDescription: 'Attendance tracking, automated wage calculation, vendor invoice administration, and SKU management for independent grocery stores.',
  },
  {
    slug: 'restaurants',
    number: '04',
    name: 'Restaurants & Hospitality',
    shortSummary: 'Kitchen and floor shift attendance, wage tracking, supplier invoice admin, and local digital presence.',
    overview: 'Restaurants, cafes, and catering kitchens run on tight shift coordination and regular ingredient deliveries. Business & Wages keeps kitchen and service staff attendance organized while assisting with supplier bills, reporting, and local online visibility.',
    image: PUBLIC_IMAGES.workforce,
    challenges: [
      'Managing kitchen, service, and delivery staff across split shifts and rotating offs',
      'Calculating accurate wages alongside staff advances, overtime, and leave',
      'Keeping recurring food and beverage vendor invoices organized each week',
      'Maintaining accurate online menus, local listings, and reservation or enquiry websites',
    ],
    softwareSupport: [
      'One-tap shift attendance, calendar visibility, and weekly hours charts',
      'Daily and monthly wage calculations with transparent advance deduction logs',
      'Team chat for shift handovers and operational announcements',
    ],
    serviceSupport: [
      'Weekly supplier invoice entry and expense categorization support',
      'Structured monthly vendor and operational cost summary spreadsheets',
      'Restaurant website development, menu updates, and local SEO optimization',
    ],
    recommendedServiceSlugs: ['invoice-processing', 'website-software-solutions', 'digital-marketing-seo'],
    scopeNote: 'Business & Wages provides administrative and software tools only; food service licensing, hospitality labor regulations, and tip/tax compliance remain under owner oversight.',
    seoTitle: 'Staff Attendance, Wages & Back-Office Support for Restaurants | Business & Wages',
    seoDescription: 'Simplify restaurant shift attendance, wage calculation, supplier invoice administration, and local digital presence with Business & Wages.',
  },
  {
    slug: 'wholesale-distributors',
    number: '05',
    name: 'Wholesale Distributors',
    shortSummary: 'Warehouse workforce tracking, B2B billing administration, and structured product data management.',
    overview: 'Wholesale distributors balance warehouse crews, delivery personnel, large B2B order volumes, and extensive vendor and buyer price lists. We combine practical workforce management software with disciplined back-office invoice, inventory, and reporting support.',
    image: PUBLIC_IMAGES.backoffice,
    challenges: [
      'Tracking attendance and overtime across warehouse pickers, packers, and drivers',
      'Reconciling multi-line supplier and customer invoices and tracking accounts receivable',
      'Updating wholesale price tiers, case quantities, and product specification sheets',
      'Consolidating weekly dispatch, stock, and billing reports for management',
    ],
    softwareSupport: [
      'Warehouse and field attendance tracking with geofence boundary options',
      'Structured employee registers and exportable monthly wage sheets',
      'Role-based access separating owners from warehouse staff',
    ],
    serviceSupport: [
      'Accounts payable and accounts receivable tracking and statement reconciliation support',
      'Bulk SKU catalog maintenance and supplier price list updates',
      'Weekly and monthly Excel operational reporting and customer database organization',
    ],
    recommendedServiceSlugs: ['invoice-processing', 'inventory-management', 'data-management-reporting'],
    scopeNote: 'Administrative support assists with document entry and operational reconciliation only and does not replace licensed accounting, customs brokerage, or regulatory trade compliance.',
    seoTitle: 'Workforce Software & Back-Office Administration for Wholesale Distributors | Business & Wages',
    seoDescription: 'Manage warehouse attendance and wages while streamlining B2B invoice administration, SKU price lists, and management reporting.',
  },
  {
    slug: 'small-retail',
    number: '06',
    name: 'Small Retail Businesses',
    shortSummary: 'Practical staff attendance, simple payroll records, and digital growth for independent retailers.',
    overview: 'Independent specialty shops, apparel boutiques, hardware stores, and neighborhood retailers need dependable tools without enterprise complexity. Business & Wages keeps team attendance and wages effortless while offering flexible remote admin and website support as you grow.',
    image: PUBLIC_IMAGES.retail,
    challenges: [
      'Owners spending evenings reconciling notebooks for staff attendance and advances',
      'Keeping product catalogs synchronized between in-store POS and online listings',
      'Limited internal bandwidth for routine vendor admin and bookkeeping prep',
      'Building a clean, mobile-friendly website and local search presence',
    ],
    softwareSupport: [
      '30-second business setup with simple employee PIN and biometric mobile login',
      'Automated monthly and daily wage sheets with instant Excel export',
      'Installable mobile app experience for owners on the shop floor',
    ],
    serviceSupport: [
      'Virtual assistant and back-office administration tailored to monthly workload',
      'Invoice entry, expense categorization, and POS catalog updates',
      'Small business website design, maintenance, and local SEO setup',
    ],
    recommendedServiceSlugs: ['virtual-assistant-back-office', 'inventory-management', 'website-software-solutions'],
    scopeNote: 'All remote support services are delivered on a custom-quoted administrative scope with clear boundaries and client approval over financial and legal decisions.',
    seoTitle: 'Employee Attendance Software & Business Support for Small Retail | Business & Wages',
    seoDescription: 'Affordable staff attendance and wage software paired with optional remote inventory, invoice, and website support for small retail businesses.',
  },
  {
    slug: 'ecommerce-businesses',
    number: '07',
    name: 'E-Commerce Businesses',
    shortSummary: 'Catalog administration, order processing support, and digital visibility for online merchants.',
    overview: 'Online stores grow quickly when product listings stay accurate, customer queries receive timely replies, and operational data stays clean. Business & Wages supports both your internal team management and your day-to-day e-commerce back office.',
    image: PUBLIC_IMAGES.digital,
    challenges: [
      'Maintaining accurate product descriptions, variants, pricing, and stock across channels',
      'Monitoring daily orders, fulfillment exceptions, and return or refund logs',
      'Handling recurring customer email and chat questions promptly',
      'Keeping storefront SEO and technical performance healthy as catalogs expand',
    ],
    softwareSupport: [
      'Attendance and wage management for packing, customer support, and studio teams',
      'Internal team messaging and leave coordination across remote or warehouse staff',
      'Exportable wage and attendance registers for monthly payroll review',
    ],
    serviceSupport: [
      'Product listing creation, catalog updates, and order processing administration',
      'Customer support coordination and return workflow tracking',
      'E-commerce storefront enhancements, technical SEO, and reporting spreadsheets',
    ],
    recommendedServiceSlugs: ['ecommerce-order-support', 'inventory-management', 'digital-marketing-seo'],
    scopeNote: 'E-commerce support covers digital catalog, order administration, and customer communication workflows; merchant compliance, tax nexus filings, and physical shipping remain under client control.',
    seoTitle: 'E-Commerce Back-Office, Order Support & Catalog Management | Business & Wages',
    seoDescription: 'Outsourced product listing management, order processing administration, inventory sync, and SEO support for e-commerce businesses.',
  } as Omit<IndustryItem, never>,
  {
    slug: 'professional-services',
    number: '08',
    name: 'Professional Service Businesses',
    shortSummary: 'Team attendance visibility, client admin coordination, reporting, and authoritative web presence.',
    overview: 'Agencies, consultancies, clinics, maintenance contractors, and local service firms rely on organized staff schedules, tidy billing administration, and clear client communication. Business & Wages brings workforce software and back-office support together under one roof.',
    image: PUBLIC_IMAGES.hero,
    challenges: [
      'Tracking daily attendance, leave balances, and overtime across office and field staff',
      'Managing scheduling, document filing, and client follow-up administration',
      'Preparing clean weekly operational spreadsheets and monthly invoicing records',
      'Maintaining an authoritative website with clear enquiry and consultation workflows',
    ],
    softwareSupport: [
      'Staff attendance calendars, weekly working-hours charts, and leave approvals',
      'Automated monthly wage summaries and secure cloud record backups',
      'Simple mobile sign-in with PIN or biometric authentication',
    ],
    serviceSupport: [
      'Virtual assistant support for inbox administration, scheduling, and documentation',
      'Accounts receivable tracking, invoice administration, and data reporting',
      'Custom corporate websites, consultation booking flows, and search optimization',
    ],
    recommendedServiceSlugs: ['virtual-assistant-back-office', 'data-management-reporting', 'website-software-solutions'],
    scopeNote: 'Business & Wages provides operational software and administrative support only and does not provide regulated legal, medical, engineering, or licensed accounting advice.',
    seoTitle: 'Workforce Software & Virtual Back-Office Support for Professional Services | Business & Wages',
    seoDescription: 'Attendance tracking, wage calculation, virtual assistant administration, reporting, and web solutions for professional service businesses.',
  },
];

export interface FaqEntry {
  category: 'Software' | 'Business Services' | 'Pricing & Billing' | 'Security & Compliance';
  question: string;
  answer: string;
}

export const FAQ_ENTRIES: FaqEntry[] = [
  {
    category: 'Software',
    question: 'What is included in the Business & Wages employee management software?',
    answer: 'The software includes business registration with a unique Business Code, employee registration with roles and PINs, optional WebAuthn biometric login, daily attendance tracking, calendar views, geofencing options, leave and correction management, automatic daily and monthly wage calculations, cash advance deductions, employee registers, Excel report exports, cloud backups, and internal team messaging.',
  },
  {
    category: 'Software',
    question: 'Can employees access their own attendance and wage records on mobile?',
    answer: 'Yes. Employees log in through the dedicated Employee Portal using your Business Code and their personal PIN (or FaceID/Fingerprint once enabled). They can check attendance, submit leave or correction requests, message teammates or the business owner, and view their wage summaries.',
  },
  {
    category: 'Software',
    question: 'Does the software work as a mobile app?',
    answer: 'Yes. Business & Wages is built as an installable Progressive Web App (PWA) for Android and iOS browsers and also supports Android builds, so owners and staff can open it directly from their phone home screen.',
  },
  {
    category: 'Business Services',
    question: 'Do I have to use the workforce software to hire Business & Wages for remote business support?',
    answer: 'No. You can use the Employee Management Software on its own, engage our Remote Business Support or Digital Solutions teams independently, or combine software and services depending on your operational requirements.',
  },
  {
    category: 'Business Services',
    question: 'Is your Invoice Processing service the same as a licensed accounting or tax firm?',
    answer: 'No. Our Invoice Processing & Accounts Administration service provides structured administrative support—such as supplier invoice entry, purchase order matching, expense categorization, statement checks, and summary preparation. We do not provide licensed public accounting, statutory auditing, legal advice, or tax filing services.',
  },
  {
    category: 'Business Services',
    question: 'Which industries do you support?',
    answer: 'We support international small and medium businesses across liquor and wine retail, convenience stores, grocery stores, restaurants, wholesale distribution, small retail, e-commerce, and professional service firms.',
  },
  {
    category: 'Pricing & Billing',
    question: 'How is pricing structured between software and outsourced services?',
    answer: 'Pricing is separated into three transparent tracks: (1) Employee Management Software uses clear regional plan pricing with one-time manual renewal; (2) Remote Business Support Services are custom-quoted based on task scope and monthly workload; and (3) Digital Solutions (websites, software, SEO) are custom-quoted per project or agreed monthly maintenance scope.',
  },
  {
    category: 'Pricing & Billing',
    question: 'How do I receive a quotation for remote support or digital projects?',
    answer: 'Submit the Request a Quote or Book a Consultation form with your required services and estimated monthly workload. Our team reviews your requirements and responds with a written scope and custom quotation—without automatic charges or hidden service subscriptions.',
  },
  {
    category: 'Security & Compliance',
    question: 'How are employee records and enquiry details protected?',
    answer: 'Workspaces are isolated by Business Code and verified role authentication. Quote and consultation enquiries are submitted securely to our backend, stored with restricted administrative access, and never exposed publicly.',
  },
  {
    category: 'Security & Compliance',
    question: 'Does Business & Wages guarantee search engine rankings or revenue growth for SEO?',
    answer: 'No. Digital marketing and SEO depend on market competition and third-party search algorithms. We focus on disciplined technical execution, clean site structure, local visibility best practices, and honest monthly progress reporting rather than unrealistic guarantees.',
  },
];

export const QUOTE_COUNTRIES = [
  'United States',
  'United Kingdom',
  'Canada',
  'Australia',
  'India',
  'United Arab Emirates',
  'Singapore',
  'New Zealand',
  'Ireland',
  'Germany',
  'Netherlands',
  'South Africa',
  'Other',
];

export const MONTHLY_WORKLOAD_OPTIONS = [
  'Light (Under 20 hours / month or small batch)',
  'Moderate (20 – 60 hours / month)',
  'Dedicated Part-Time (60 – 100 hours / month)',
  'Full-Time / High Volume (100+ hours / month)',
  'One-Time Project (Website / Software / Setup)',
  'Not sure yet — help me estimate',
];

export const CONTACT_METHOD_OPTIONS = [
  { value: 'email', label: 'Business Email' },
  { value: 'video_call', label: 'Video Consultation' },
  { value: 'phone', label: 'Phone Call' },
  { value: 'whatsapp', label: 'WhatsApp Message' },
];
