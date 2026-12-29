import { fileURLToPath } from 'node:url';
import { htmlToPdf } from './chrome.js';

const html = `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>Office Rental Agreement</title><style>
@page { size: A4; margin: 24mm 22mm; }
body { font: 11.5pt/1.6 Georgia, serif; color: #111; }
h1 { font-size: 20pt; } h2 { font-size: 13pt; margin-top: 18pt; break-after: avoid; }
.new { break-before: page; }
</style></head><body>
<h1>Office Rental Agreement</h1>
<p>This is a fictional sample made for the AI Assistant demo. It is not legal advice and names no real person or property.</p>
<p>This agreement is between Meera Estates (the "Owner") and Nimbus Studio (the "Tenant") for the second floor of Lotus Chambers, Baner Road, Pune. It starts on 1 February 2027 and runs for 36 months.</p>
<h2>1. Rent</h2>
<p>The monthly rent is ₹1,45,000 plus GST. It is due by the 7th of each month by bank transfer. If the rent is late by more than 5 days, the Tenant pays ₹500 for each further day. The rent goes up by 6 percent after every 12 months.</p>
<h2>2. Security deposit</h2>
<p>The Tenant pays a deposit of ₹8,70,000, equal to six months of rent, before moving in. The Owner returns it within 30 days after the Tenant leaves, minus unpaid rent and the cost of repairing damage. Normal wear is not damage. The deposit earns no interest.</p>
<h2 class="new">3. Repairs and maintenance</h2>
<p>The Owner pays for structural repairs, the lift, the roof and the main water line. The Tenant pays for small repairs below ₹5,000, cleaning, bulbs and air conditioner servicing. The Owner must begin urgent repairs, such as a major water leak, within 24 hours of a written message.</p>
<h2>4. Electricity, water and parking</h2>
<p>Electricity is billed on a separate meter and paid by the Tenant. Water is included in the rent. The rent covers 6 car spaces and 20 two-wheeler spaces. Each extra car space costs ₹3,000 a month.</p>
<h2>5. Changes to the office</h2>
<p>The Tenant may add furniture and removable partitions. Drilling into beams, moving walls or changing the electrical layout needs written consent from the Owner. The Tenant removes its fittings when it leaves.</p>
<h2 class="new">6. Ending the agreement early</h2>
<p>Neither side can end the agreement in the first 12 months, called the lock-in period. If the Tenant leaves during the lock-in, it pays the rent for the remaining lock-in months. After that, either side can end the agreement with 90 days of written notice.</p>
<h2>7. Subletting</h2>
<p>The Tenant cannot rent the office to anyone else without written consent from the Owner. Freelancers and guests who work with the Tenant are allowed.</p>
<h2>8. Renewal and disputes</h2>
<p>To renew, the Tenant writes to the Owner at least 120 days before the end date. The two sides first try to settle disputes by discussion within 30 days. After that, a dispute goes to arbitration in Pune.</p>
</body></html>`;

htmlToPdf(html, fileURLToPath(new URL('../samples/office-rental-agreement.pdf', import.meta.url)));
