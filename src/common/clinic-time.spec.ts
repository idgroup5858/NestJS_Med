import * as vm from 'node:vm';

describe('tz probe', () => {
  it('probe', () => {
    const real = vm.runInThisContext('process') as NodeJS.Process;
    const out: string[] = [];
    out.push(`same=${real === process} sandboxTZ=${process.env.TZ} realTZ=${real.env.TZ}`);
    const probe = () => new Date(Date.UTC(2026, 0, 15, 12)).getTimezoneOffset();
    out.push(`initial=${probe()}`);
    process.env.TZ = 'America/New_York';
    out.push(`sandbox set NY → ${probe()}`);
    real.env.TZ = 'America/New_York';
    out.push(`real set NY → ${probe()}`);
    real.env.TZ = 'Pacific/Kiritimati';
    out.push(`real set Kiritimati → ${probe()}`);
    delete real.env.TZ;
    out.push(`real deleted → ${probe()}`);
    console.log(out.join('\n'));
  });
});
