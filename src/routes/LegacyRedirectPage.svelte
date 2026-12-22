<script lang="ts">
  import { readBoardFilters, bestRunSearch } from '@/pages/rankings/records/record-boards';
  import { router } from './router';

  $effect(() => {
    const pathname = router.route.pathname;
    const viewerId = router.route.params.viewerId;
    if (
      pathname.startsWith('/profile/') &&
      pathname.endsWith('/veterans') &&
      router.route.params.accountId
    ) {
      void router.navigate('/veterans/:accountId', {
        params: { accountId: router.route.params.accountId },
        replace: true
      });
    } else if (pathname === '/rankings/runs') {
      const filters = readBoardFilters(location.search);
      void router.navigate('/training', {
        replace: true,
        search: '?' + bestRunSearch(filters, filters.page)
      });
    } else if (pathname === '/simulator' || pathname === '/simulator/') {
      void router.navigate('/simulator/hp', { replace: true, search: location.search });
    } else if (pathname === '/simulator/build') {
      void router.navigate('/simulator/skills', { replace: true, search: location.search });
    } else if (pathname === '/team-trials' || pathname === '/team-trials/') {
      void router.navigate('/competitive/team-trials', { replace: true });
    } else if (pathname === '/competitive' || pathname === '/competitive/') {
      void router.navigate('/competitive/cm-data', { replace: true });
    } else if (pathname === '/tools/support-cards' || pathname === '/tools/support-cards/') {
      // Support card usage moved into CM Data as its own tab.
      const search = new URLSearchParams(location.search);
      search.set('tab', 'support-cards');
      void router.navigate('/competitive/cm-data', {
        replace: true,
        search: `?${search.toString()}`
      });
    } else if (pathname === '/inheritance' || pathname === '/support-cards') {
      void router.navigate('/database', { replace: true });
    } else if (pathname === '/shame' || pathname.startsWith('/shame/')) {
      if (viewerId)
        void router.navigate('/activity/:viewerId', { params: { viewerId }, replace: true });
      else void router.navigate('/activity', { replace: true });
    } else {
      void router.navigate('/', { replace: true });
    }
  });
</script>

<svelte:head>
  <meta
    name="robots"
    content="noindex"
  />
</svelte:head>
