// SPDX-License-Identifier: AGPL-3.0-or-later

// "Opslaan als" in the demo (review M1.1 m3): the mock answers with a made-up Windows path and
// saves nothing. The demo offers the text as a browser download instead and names only the file,
// so no path of a computer shows (decision 26).

import type { MockApi } from '../bridge/mock/mock-api';

export function installDownloads(mock: Pick<MockApi, 'saveTextAs'>): void {
  const save = mock.saveTextAs.bind(mock);
  mock.saveTextAs = async (name: string, content: string) => {
    await save(name, content); // the mock's own record of the call
    const type = name.toLowerCase().endsWith('.csv') ? 'text/csv' : 'text/plain';
    const url = URL.createObjectURL(new Blob([content], { type: `${type};charset=utf-8` }));
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    a.click();
    // After the browser has taken the download.
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
    return name;
  };
}
