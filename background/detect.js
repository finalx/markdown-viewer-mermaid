
md.detect = ({storage: {state}, inject}) => {

  var onwakeup = true

  var ff = (id, info, done) => {
    if (chrome.runtime.getBrowserInfo === undefined) {
      // chrome
      done('load')
    }
    else {
      var manifest = chrome.runtime.getManifest()
      if (manifest.browser_specific_settings && manifest.browser_specific_settings.gecko) {
        // changeInfo/tab.url are not available without the tabs permission
        // on Firefox; the loading event itself is enough to try injecting.
        // Firefox's chrome.* namespace is callback based; do not assume
        // chrome.tabs.sendMessage returns a Promise there.
        chrome.tabs.sendMessage(id, {message: 'ping'}, () => {
          done(chrome.runtime.lastError ? 'load' : 'noop')
        })
      }
      else {
        done('load')
      }
    }
  }

  var tab = (id, info, tab) => {

    if (info.status === 'loading') {
      // changeInfo only carries `url` when the URL changed; fall back to the
      // tab object, which Firefox always provides on a loading update.
      ff(id, {url: info.url || (tab && tab.url)}, (action) => {
        if (action === 'noop') {
          return
        }
        // Firefox's scripting API is Promise based; Chrome returns a Promise
        // in MV3 as well. Do not pass the callback form here.
        chrome.scripting.executeScript({
          target: {tabId: id},
          func: () =>
            JSON.stringify({
              url: window.location.href,
              header: document.contentType,
              loaded: !!window.state,
            })
        }).then((res) => {
          try {
            var win = JSON.parse(res[0].result)
            if (!win) {
              return
            }
          }
          catch (err) {
            // JSON parse error
            return
          }

          if (win.loaded) {
            // anchor
            return
          }

          if (detect(win.header, win.url)) {
            if (onwakeup && chrome.webRequest) {
              onwakeup = false
              chrome.tabs.reload(id)
            }
            else {
              inject(id)
            }
          }
        }).catch(() => {
          // origin not allowed, or the tab went away
        })
      })
    }
  }

  var detect = (content, url) => {
    var location = new URL(url)

    var origin =
      state.origins[location.origin] ||

      state.origins[location.protocol + '//' + location.hostname] ||
      state.origins[location.protocol + '//' + location.host] ||
      state.origins[location.protocol + '//*.' + location.hostname.replace(/^[^.]+\.(.*)/, '$1')] ||
      state.origins[location.protocol + '//*.' + location.host.replace(/^[^.]+\.(.*)/, '$1')] ||

      state.origins['*://' + location.hostname] ||
      state.origins['*://' + location.host] ||
      state.origins['*://*.' + location.hostname.replace(/^[^.]+\.(.*)/, '$1')] ||
      state.origins['*://*.' + location.host.replace(/^[^.]+\.(.*)/, '$1')] ||

      state.origins['*://*']

    return (
      (origin && origin.header && origin.path && origin.match && /\btext\/(?:(?:(?:x-)?markdown)|plain)\b/i.test(content) && new RegExp(origin.match).test(location.href)) ||
      (origin && origin.header && !origin.path && /\btext\/(?:(?:(?:x-)?markdown)|plain)\b/i.test(content)) ||
      (origin && origin.path && origin.match && !origin.header && new RegExp(origin.match).test(location.href))
        ? origin
        : undefined
    )
  }

  return {tab}
}
