type ListingVerdict = {
  pass: boolean;
  summary: string;
};

type InspectListingMessage = {
  type: 'INSPECT_LISTING';
  payload: {
    title: string;
    price: number;
    rawText: string;
  };
};

type InspectionResponse =
  | { success: true; verdict: ListingVerdict }
  | { success: false; error: string };

export default defineContentScript({
  matches: ['https://*.facebook.com/marketplace/*', 'https://*.craigslist.org/*'],
  main() {
    console.log('[Greenlight] Content copilot loaded.');

    const processedIds = new Set<string>();

    function inspectVisibleCards() {
      const cards = document.querySelectorAll<HTMLElement>(
        'a[href*="/marketplace/item/"], li.cl-static-search-result, li.cl-search-result',
      );

      cards.forEach((card) => {
        const link = card instanceof HTMLAnchorElement
          ? card
          : card.querySelector<HTMLAnchorElement>('a[href]');
        const url = link?.href;
        if (!url || processedIds.has(url)) return;

        const text = card.innerText || '';
        const priceMatch = text.match(/\$([\d,]+(?:\.\d{2})?)/);
        const priceText = priceMatch?.[1];
        const price = priceText ? Number(priceText.replace(/,/g, '')) : null;

        if (price === null || !Number.isFinite(price) || price < 500 || price === 1234) {
          card.style.opacity = '0.35';
          processedIds.add(url);
          return;
        }

        processedIds.add(url);
        card.style.position = 'relative';
        card.style.border = '2px solid #eab308';

        void browser.runtime
          .sendMessage<InspectListingMessage, InspectionResponse>({
            type: 'INSPECT_LISTING',
            payload: { title: text.split('\n')[0] || 'Unknown Car', price, rawText: text },
          })
          .then((response) => {
            if (!response?.success) {
              card.style.border = '1px solid #94a3b8';
              console.error(
                '[Greenlight] Listing inspection failed:',
                response?.error ?? 'No response from background script',
              );
              return;
            }

            const { pass, summary } = response.verdict;
            const badge = document.createElement('div');
            badge.style.position = 'absolute';
            badge.style.top = '6px';
            badge.style.left = '6px';
            badge.style.padding = '3px 8px';
            badge.style.borderRadius = '4px';
            badge.style.fontSize = '11px';
            badge.style.fontWeight = '700';
            badge.style.color = '#ffffff';
            badge.style.zIndex = '999';

            if (pass) {
              card.style.border = '3px solid #10b981';
              badge.style.backgroundColor = '#059669';
              badge.innerText = `DEAL: ${summary}`;
            } else {
              card.style.border = '2px solid #ef4444';
              badge.style.backgroundColor = '#dc2626';
              badge.innerText = `FLAG: ${summary}`;
            }

            card.appendChild(badge);
          })
          .catch((error: unknown) => {
            card.style.border = '1px solid #94a3b8';
            console.error('[Greenlight] Could not reach the background script:', error);
          });
      });
    }

    inspectVisibleCards();
    const observer = new MutationObserver(inspectVisibleCards);
    observer.observe(document.body, { childList: true, subtree: true });
  },
});
