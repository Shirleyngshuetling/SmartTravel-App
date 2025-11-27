import re
import requests



# The text you want to search through
text_data = """<!DOCTYPE html>
<html class="client-nojs vector-feature-language-in-header-disabled vector-feature-language-in-main-page-header-disabled vector-feature-page-tools-pinned-disabled vector-feature-toc-pinned-clientpref-1 vector-feature-main-menu-pinned-disabled vector-feature-limited-width-clientpref-1 vector-feature-limited-width-content-enabled vector-feature-custom-font-size-clientpref--excluded vector-feature-appearance-pinned-clientpref-1 vector-feature-night-mode-enabled skin-theme-clientpref-day vector-sticky-header-enabled vector-toc-available" lang="en" dir="ltr">
<head>
<meta charset="UTF-8">
<title>File:Entrance to Wollaton Hall Stable Block - geograph.org.uk - 919090.jpg - Wikimedia Commons</title>
<script>(function(){var className="client-js vector-feature-language-in-header-disabled vector-feature-language-in-main-page-header-disabled vector-feature-page-tools-pinned-disabled vector-feature-toc-pinned-clientpref-1 vector-feature-main-menu-pinned-disabled vector-feature-limited-width-clientpref-1 vector-feature-limited-width-content-enabled vector-feature-custom-font-size-clientpref--excluded vector-feature-appearance-pinned-clientpref-1 vector-feature-night-mode-enabled skin-theme-clientpref-day vector-sticky-header-enabled vector-toc-available";var cookie=document.cookie.match(/(?:^|; )commonswikimwclientpreferences=([^;]+)/);if(cookie){cookie[1].split('%2C').forEach(function(pref){className=className.replace(new RegExp('(^| )'+pref.replace(/-clientpref-\w+$|[^\w-]+/g,'')+'-clientpref-\\w+( |$)'),'$1'+pref+'$2');});}document.documentElement.className=className;}());RLCONF={"wgBreakFrames":true,"wgSeparatorTransformTable":["",""],"wgDigitTransformTable":["",""],"wgDefaultDateFormat":"dmy","wgMonthNames":["","January","February","March","April","May","June","July","August","September","October","November","December"],"wgRequestId":"666b4128-9461-4ff5-b38b-0edeac54265f","wgCanonicalNamespace":"File","wgCanonicalSpecialPageName":false,"wgNamespaceNumber":6,"wgPageName":"File:Entrance_to_Wollaton_Hall_Stable_Block_-_geograph.org.uk_-_919090.jpg","wgTitle":"Entrance to Wollaton Hall Stable Block - geograph.org.uk - 919090.jpg","wgCurRevisionId":957737933,"wgRevisionId":957737933,"wgArticleId":13603419,"wgIsArticle":true,"wgIsRedirect":false,"wgAction":"view","wgUserName":null,"wgUserGroups":["*"],"wgCategories":["Information field template with formatting","CC-BY-SA-2.0","Images from Geograph Britain and Ireland","United Kingdom photographs taken on 2008-08-12","Images by Oxyman from the Geograph British Isles project","Wollaton Hall Stable Block","Carriage arches in the United Kingdom"],"wgPageViewLanguage":"en","wgPageContentLanguage":"en","wgPageContentModel":"wikitext","wgRelevantPageName":"File:Entrance_to_Wollaton_Hall_Stable_Block_-_geograph.org.uk_-_919090.jpg","wgRelevantArticleId":13603419,"wgTempUserName":null,"wgIsProbablyEditable":true,"wgRelevantPageIsProbablyEditable":true,"wgRestrictionEdit":[],"wgRestrictionMove":[],"wgRestrictionUpload":[],"wgNoticeProject":"commons","wgMediaViewerOnClick":true,"wgMediaViewerEnabledByDefault":false,"wgVisualEditor":{"pageLanguageCode":"en","pageLanguageDir":"ltr","pageVariantFallbacks":"en"},"wgMFDisplayWikibaseDescriptions":{"search":true,"watchlist":true,"tagline":true,"nearby":true},"wgWMESchemaEditAttemptStepOversample":false,"wgWMEPageLength":900,"wbUserPreferredContentLanguages":["en"],"wbUserSpecifiedLanguages":["en"],"wbCopyright":{"version":"wikibase-1","messageHtml":"By clicking \"publish\", you agree to the \u003Ca href=\"/wiki/Commons:Copyrights\" class=\"mw-redirect\" title=\"Commons:Copyrights\"\u003Eterms of use\u003C/a\u003E, and you irrevocably agree to release your contribution under the \u003Ca rel=\"nofollow\" class=\"external text\" href=\"https://creativecommons.org/publicdomain/zero/1.0/\"\u003ECreative Commons CC0 License\u003C/a\u003E."},"wbBadgeItems":[],"wbMultiLingualStringLimit":250,"wbTaintedReferencesEnabled":false,"wgMetricsPlatformUserExperiments":{"active_experiments":[],"overrides":[],"enrolled":[],"assigned":[],"subject_ids":[],"sampling_units":[],"coordinator":[]},"wbEntityId":"M13603419","wgEditSubmitButtonLabelPublish":true,"wgCoordinates":{"lat":52.94707,"lon":-1.2104},"upwizPropertyTitles":{"P180":"Main subjects visible in this work"},"upwizPropertyPlaceholders":{"P180":"e.g., Angolan giraffe"},"upwizPropertyCopyLabels":{"P180":"Main subjects"},"wgULSPosition":"personal","wgULSisCompactLinksEnabled":true,"wgVector2022LanguageInHeader":false,"wgULSisLanguageSelectorEmpty":false,"wbmiDefaultProperties":["P180"],"wbmiPropertyTitles":{"P180":"Items portrayed in this file"},"wbmiPropertyTypes":{"P180":"wikibase-item","P571":"time","P6216":"wikibase-item","P275":"wikibase-item","P1476":"monolingualtext","P2093":"string","P170":"wikibase-item","P3831":"wikibase-item","P2699":"url","P7482":"wikibase-item","P973":"url","P7384":"external-id","P137":"wikibase-item","P1259":"globe-coordinate","P7787":"quantity","P9149":"globe-coordinate","P1163":"string","P31":"wikibase-item","P1071":"wikibase-item"},"wbmiRepoApiUrl":"/w/api.php","wbmiHelpUrls":{"P180":"https://commons.wikimedia.org/wiki/Special:MyLanguage/Commons:Depicts"},"wbmiExternalEntitySearchBaseUri":"https://www.wikidata.org/w/api.php","wbmiSupportedDataTypes":["wikibase-item","string","quantity","time","monolingualtext","external-id","globe-coordinate","url"],"wbCurrentRevision":957737933,"wbEntity":{"type":"mediainfo","id":"M13603419","labels":{"en":{"language":"en","value":"Entrance to Wollaton Hall Stable Block"}},"descriptions":[],"statements":{"P571":[{"mainsnak":{"snaktype":"value","property":"P571","hash":"698e29f20236154c504bfdab564751655201b971","datavalue":{"value":{"time":"+2008-08-12T00:00:00Z","timezone":0,"before":0,"after":0,"precision":11,"calendarmodel":"http://www.wikidata.org/entity/Q1985727"},"type":"time"}},"type":"statement","id":"M13603419$3A99910D-19D6-4F4E-BCC8-5568E4DFB76D","rank":"normal"}],"P6216":[{"mainsnak":{"snaktype":"value","property":"P6216","hash":"5570347fdc76d2a80732f51ea10ee4b144a084e0","datavalue":{"value":{"entity-type":"item","numeric-id":50423863,"id":"Q50423863"},"type":"wikibase-entityid"}},"type":"statement","id":"M13603419$08E01592-FD76-4D0C-99A5-754C99CE334E","rank":"normal"}],"P275":[{"mainsnak":{"snaktype":"value","property":"P275","hash":"a62aa88e8696cafc169e9591e6d34b5d3ec5b93e","datavalue":{"value":{"entity-type":"item","numeric-id":19068220,"id":"Q19068220"},"type":"wikibase-entityid"}},"type":"statement","qualifiers":{"P1476":[{"snaktype":"value","property":"P1476","hash":"bb00031c4666c9c22cdf046a1cbceec08d800f60","datavalue":{"value":{"text":"Entrance to Wollaton Hall Stable Block","language":"en"},"type":"monolingualtext"}}],"P2093":[{"snaktype":"value","property":"P2093","hash":"3dfcf567bb045aedb6623e8ea894e46cd66d9c10","datavalue":{"value":"Oxymoron","type":"string"}}]},"qualifiers-order":["P1476","P2093"],"id":"M13603419$2782A5A6-F09A-425A-8CD8-3A477816C01D","rank":"normal"}],"P170":[{"mainsnak":{"snaktype":"somevalue","property":"P170","hash":"d3550e860f988c6675fff913440993f58f5c40c5"},"type":"statement","qualifiers":{"P3831":[{"snaktype":"value","property":"P3831","hash":"c5e04952fd00011abf931be1b701f93d9e6fa5d7","datavalue":{"value":{"entity-type":"item","numeric-id":33231,"id":"Q33231"},"type":"wikibase-entityid"}}],"P2699":[{"snaktype":"value","property":"P2699","hash":"1695109783176f167963d67afd3e014b9db2a5b9","datavalue":{"value":"https://www.geograph.org.uk/profile/9025","type":"string"}}],"P2093":[{"snaktype":"value","property":"P2093","hash":"3dfcf567bb045aedb6623e8ea894e46cd66d9c10","datavalue":{"value":"Oxymoron","type":"string"}}]},"qualifiers-order":["P3831","P2699","P2093"],"id":"M13603419$99EDC98F-0AFF-4643-A730-7D021268A524","rank":"normal"}],"P7482":[{"mainsnak":{"snaktype":"value","property":"P7482","hash":"b82dd47222a210c6dc1f428b693c2fbf7b0e0d6e","datavalue":{"value":{"entity-type":"item","numeric-id":74228490,"id":"Q74228490"},"type":"wikibase-entityid"}},"type":"statement","qualifiers":{"P973":[{"snaktype":"value","property":"P973","hash":"3ea67acec6f1710eb240e9ff2bd31c7063ac0ec9","datavalue":{"value":"https://www.geograph.org.uk/photo/919090","type":"string"}}],"P7384":[{"snaktype":"value","property":"P7384","hash":"bb990f2f6a45cc73423bcecaf350e6b5c7573892","datavalue":{"value":"919090","type":"string"}}],"P137":[{"snaktype":"value","property":"P137","hash":"6c10984f940287831abe4f9cc1108340b92dd359","datavalue":{"value":{"entity-type":"item","numeric-id":1503119,"id":"Q1503119"},"type":"wikibase-entityid"}}]},"qualifiers-order":["P973","P7384","P137"],"id":"M13603419$F2F0BDED-3A7A-44FA-91A7-B38B54C48869","rank":"normal"}],"P1259":[{"mainsnak":{"snaktype":"value","property":"P1259","hash":"8349a2621078bc4f51097e892ee578323ec76110","datavalue":{"value":{"latitude":52.94707,"longitude":-1.2104,"altitude":null,"precision":1.0e-5,"globe":"http://www.wikidata.org/entity/Q2"},"type":"globecoordinate"}},"type":"statement","qualifiers":{"P7787":[{"snaktype":"value","property":"P7787","hash":"d1ac7394a145478bcb7cd9db960697034982f34f","datavalue":{"value":{"amount":"+315","unit":"http://www.wikidata.org/entity/Q28390"},"type":"quantity"}}]},"qualifiers-order":["P7787"],"id":"M13603419$8B8C7A58-8605-4CB4-9E16-D96823E83BFC","rank":"normal"}],"P9149":[{"mainsnak":{"snaktype":"value","property":"P9149","hash":"956e3fb0d9f8d91f1be38aad12786d8d2349b4f9","datavalue":{"value":{"latitude":52.94761,"longitude":-1.211,"altitude":null,"precision":1.0e-5,"globe":"http://www.wikidata.org/entity/Q2"},"type":"globecoordinate"}},"type":"statement","qualifiers":{"P7787":[{"snaktype":"value","property":"P7787","hash":"d1ac7394a145478bcb7cd9db960697034982f34f","datavalue":{"value":{"amount":"+315","unit":"http://www.wikidata.org/entity/Q28390"},"type":"quantity"}}]},"qualifiers-order":["P7787"],"id":"M13603419$C3651EBD-4A10-422F-B7CE-581E655DFDD3","rank":"normal"}],"P1163":[{"mainsnak":{"snaktype":"value","property":"P1163","hash":"723d30b878d4a8deb968b0db429888e5353661a2","datavalue":{"value":"image/jpeg","type":"string"}},"type":"statement","id":"M13603419$6CB5C549-F63C-48FA-A41A-7D409D3633FA","rank":"normal"}],"P7384":[{"mainsnak":{"snaktype":"value","property":"P7384","hash":"bb990f2f6a45cc73423bcecaf350e6b5c7573892","datavalue":{"value":"919090","type":"string"}},"type":"statement","id":"M13603419$228C7F24-4F0C-4930-9DB5-1A18A9826F01","rank":"normal"}],"P31":[{"mainsnak":{"snaktype":"value","property":"P31","hash":"78817782cf2abc9d185934ba3b526591e12840f2","datavalue":{"value":{"entity-type":"item","numeric-id":125191,"id":"Q125191"},"type":"wikibase-entityid"}},"type":"statement","id":"M13603419$B13BD70D-153F-4674-9DE6-F606300DC5B9","rank":"normal"}],"P180":[{"mainsnak":{"snaktype":"value","property":"P180","hash":"8172f40b3f8b9d0deac47336a70573ba7c7a6e46","datavalue":{"value":{"entity-type":"item","numeric-id":350723,"id":"Q350723"},"type":"wikibase-entityid"}},"type":"statement","id":"M13603419$F3347AB5-E060-4CF6-93F1-B161C31BA2EA","rank":"normal"},{"mainsnak":{"snaktype":"value","property":"P180","hash":"55ff0e57c481c4041d61b6a791149c82921fea25","datavalue":{"value":{"entity-type":"item","numeric-id":21885994,"id":"Q21885994"},"type":"wikibase-entityid"}},"type":"statement","id":"M13603419$DD8033A2-37F1-4BD7-BF6C-C62EF1567B14","rank":"normal"}],"P1071":[{"mainsnak":{"snaktype":"value","property":"P1071","hash":"bd9a1ee860e9e6922460a8937a068123b223649e","datavalue":{"value":{"entity-type":"item","numeric-id":21885994,"id":"Q21885994"},"type":"wikibase-entityid"}},"type":"statement","id":"M13603419$F1F3BC6B-B10A-4758-B7CD-881B15D6ED0F","rank":"normal"}]}},"wbmiMinCaptionLength":5,"wbmiMaxCaptionLength":250,"wbmiParsedMessageAnonEditWarning":"\u003Cp\u003EYou are not logged in and your \u003Ca href=\"https://en.wikipedia.org/wiki/IP_address\" class=\"extiw\" title=\"w:IP address\"\u003EIP address\u003C/a\u003E will be publicly visible if you make any edits. \u003Ca href=\"/wiki/Special:UserLogin\" title=\"Special:UserLogin\"\u003ELogging in\u003C/a\u003E or \u003Ca href=\"/wiki/Special:CreateAccount\" title=\"Special:CreateAccount\"\u003Ecreating an account\u003C/a\u003E will conceal your IP address and provide you with many other \u003Ca href=\"https://en.wikipedia.org/wiki/Wikipedia:Why_create_an_account%3F\" class=\"extiw\" title=\"w:Wikipedia:Why create an account?\"\u003Ebenefits\u003C/a\u003E. Please do not save test edits. If you want to experiment, please use the \u003Ca href=\"/wiki/Commons:Sandbox\" title=\"Commons:Sandbox\"\u003ESandbox\u003C/a\u003E.\n\u003C/p\u003E","wbmiProtectionMsg":null,"wbmiShowIPEditingWarning":false,"wgCheckUserClientHintsHeadersJsApi":["brands","architecture","bitness","fullVersionList","mobile","model","platform","platformVersion"]};
RLSTATE={"ext.gadget.Long-Image-Names-in-Categories":"ready","ext.globalCssJs.user.styles":"ready","site.styles":"ready","user.styles":"ready","ext.globalCssJs.user":"ready","user":"ready","user.options":"loading","ext.kartographer.style":"ready","wikibase.alltargets":"ready","wikibase.desktop":"ready","jquery.wikibase.toolbar.styles":"ready","ext.wikimediamessages.styles":"ready","mediawiki.interface.helpers.styles":"ready","mediawiki.interface.helpers.linker.styles":"ready","mediawiki.action.view.filepage":"ready","skins.vector.search.codex.styles":"ready","skins.vector.styles":"ready","skins.vector.icons":"ready","filepage":"ready","ext.visualEditor.desktopArticleTarget.noscript":"ready","ext.uls.pt":"ready","wikibase.mediainfo.filepage.styles":"ready","wikibase.mediainfo.statements.styles":"ready"};RLPAGEMODULES=["ext.xLab","ext.kartographer.link","wikibase.entityPage.entityLoaded","wikibase.ui.entityViewInit","mediawiki.action.view.metadata","site","mediawiki.page.ready","skins.vector.js","ext.centralNotice.geoIP","ext.centralNotice.startUp","ext.gadget.Slideshow","ext.gadget.ZoomViewer","ext.gadget.CollapsibleTemplates","ext.gadget.Stockphoto","ext.gadget.WatchlistNotice","ext.gadget.AjaxQuickDelete","ext.gadget.WikiMiniAtlas","ext.gadget.LanguageSelect","ext.gadget.PictureOfTheYearEnhancements","ext.urlShortener.toolbar","ext.centralauth.centralautologin","mmv.bootstrap","ext.visualEditor.desktopArticleTarget.init","ext.visualEditor.targetLoader","ext.echo.centralauth","ext.eventLogging","ext.wikimediaEvents","ext.wikimediaEvents.wikibase","ext.navigationTiming","ext.uls.compactlinks","ext.uls.interface","wikibase.mediainfo.filePageDisplay","ext.checkUser.clientHints"];</script>
<script>(RLQ=window.RLQ||[]).push(function(){mw.loader.impl(function(){return["user.options@12s5i",function($,jQuery,require,module){mw.user.tokens.set({"patrolToken":"+\\","watchToken":"+\\","csrfToken":"+\\"});
}];});});</script>
<link rel="stylesheet" href="/w/load.php?lang=en&amp;modules=ext.kartographer.style%7Cext.uls.pt%7Cext.visualEditor.desktopArticleTarget.noscript%7Cext.wikimediamessages.styles%7Cfilepage%7Cjquery.wikibase.toolbar.styles%7Cmediawiki.action.view.filepage%7Cmediawiki.interface.helpers.linker.styles%7Cmediawiki.interface.helpers.styles%7Cskins.vector.icons%2Cstyles%7Cskins.vector.search.codex.styles%7Cwikibase.alltargets%2Cdesktop%7Cwikibase.mediainfo.filepage.styles%7Cwikibase.mediainfo.statements.styles&amp;only=styles&amp;skin=vector-2022">
<script async="" src="/w/load.php?lang=en&amp;modules=startup&amp;only=scripts&amp;raw=1&amp;skin=vector-2022"></script>
<meta name="ResourceLoaderDynamicStyles" content="">
<link rel="stylesheet" href="/w/load.php?lang=en&amp;modules=ext.gadget.Long-Image-Names-in-Categories&amp;only=styles&amp;skin=vector-2022">
<link rel="stylesheet" href="/w/load.php?lang=en&amp;modules=site.styles&amp;only=styles&amp;skin=vector-2022">
<meta name="generator" content="MediaWiki 1.46.0-wmf.3">
<meta name="referrer" content="origin">
<meta name="referrer" content="origin-when-cross-origin">
<meta name="robots" content="max-image-preview:standard">
<meta name="format-detection" content="telephone=no">
<meta property="og:image" content="https://upload.wikimedia.org/wikipedia/commons/0/01/Entrance_to_Wollaton_Hall_Stable_Block_-_geograph.org.uk_-_919090.jpg">
<meta property="og:image:width" content="776">
<meta property="og:image:height" content="1200">
<meta name="viewport" content="width=1120">
<meta property="og:title" content="File:Entrance to Wollaton Hall Stable Block - geograph.org.uk - 919090.jpg - Wikimedia Commons">
<meta property="og:type" content="website">
<link rel="preconnect" href="//upload.wikimedia.org">
<link rel="alternate" href="https://commons.wikimedia.org/wiki/Special:EntityData/M13603419.json" type="application/json">
<link rel="alternate" href="https://commons.wikimedia.org/wiki/Special:EntityData/M13603419.php" type="application/vnd.php.serialized">
<link rel="alternate" href="https://commons.wikimedia.org/wiki/Special:EntityData/M13603419.n3" type="text/n3">
<link rel="alternate" href="https://commons.wikimedia.org/wiki/Special:EntityData/M13603419.ttl" type="text/turtle">
<link rel="alternate" href="https://commons.wikimedia.org/wiki/Special:EntityData/M13603419.nt" type="application/n-triples">
<link rel="alternate" href="https://commons.wikimedia.org/wiki/Special:EntityData/M13603419.rdf" type="application/rdf+xml">
<link rel="alternate" href="https://commons.wikimedia.org/wiki/Special:EntityData/M13603419.jsonld" type="application/ld+json">
<link rel="alternate" type="application/x-wiki" title="Edit" href="/w/index.php?title=File:Entrance_to_Wollaton_Hall_Stable_Block_-_geograph.org.uk_-_919090.jpg&amp;action=edit">
<link rel="apple-touch-icon" href="/static/apple-touch/commons.png">
<link rel="icon" href="/static/favicon/commons.ico">
<link rel="search" type="application/opensearchdescription+xml" href="/w/rest.php/v1/search" title="Wikimedia Commons">
<link rel="EditURI" type="application/rsd+xml" href="//commons.wikimedia.org/w/api.php?action=rsd">
<link rel="canonical" href="https://commons.wikimedia.org/wiki/File:Entrance_to_Wollaton_Hall_Stable_Block_-_geograph.org.uk_-_919090.jpg">
<link rel="license" href="https://creativecommons.org/licenses/by-sa/4.0/">
<link rel="alternate" type="application/atom+xml" title="Wikimedia Commons Atom feed" href="/w/index.php?title=Special:RecentChanges&amp;feed=atom">
<link rel="dns-prefetch" href="//meta.wikimedia.org" />
<link rel="dns-prefetch" href="auth.wikimedia.org">
</head>
<body class="skin--responsive skin-vector skin-vector-search-vue mediawiki ltr sitedir-ltr mw-hide-empty-elt ns-6 ns-subject mw-editable page-File_Entrance_to_Wollaton_Hall_Stable_Block_-_geograph_org_uk_-_919090_jpg rootpage-File_Entrance_to_Wollaton_Hall_Stable_Block_-_geograph_org_uk_-_919090_jpg skin-vector-2022 action-view wb-entitypage wb-mediainfopage wb-mediainfopage-M13603419">
<div id="mw-aria-live-region" class="mw-aria-live-region" aria-live="polite"></div><a class="mw-jump-link" href="#bodyContent">Jump to content</a>
<div class="vector-header-container">
	<header class="vector-header mw-header no-font-mode-scale">
		<div class="vector-header-start">
			<nav class="vector-main-menu-landmark" aria-label="Site">
				
<div id="vector-main-menu-dropdown" class="vector-dropdown vector-main-menu-dropdown vector-button-flush-left vector-button-flush-right"  title="Main menu" >
	<input type="checkbox" id="vector-main-menu-dropdown-checkbox" role="button" aria-haspopup="true" data-event-name="ui.dropdown-vector-main-menu-dropdown" class="vector-dropdown-checkbox "  aria-label="Main menu"  >
	<label id="vector-main-menu-dropdown-label" for="vector-main-menu-dropdown-checkbox" class="vector-dropdown-label cdx-button cdx-button--fake-button cdx-button--fake-button--enabled cdx-button--weight-quiet cdx-button--icon-only " aria-hidden="true"  ><span class="vector-icon mw-ui-icon-menu mw-ui-icon-wikimedia-menu"></span>

<span class="vector-dropdown-label-text">Main menu</span>
	</label>
	<div class="vector-dropdown-content">


				<div id="vector-main-menu-unpinned-container" class="vector-unpinned-container">
		
<div id="vector-main-menu" class="vector-main-menu vector-pinnable-element">
	<div
	class="vector-pinnable-header vector-main-menu-pinnable-header vector-pinnable-header-unpinned"
	data-feature-name="main-menu-pinned"
	data-pinnable-element-id="vector-main-menu"
	data-pinned-container-id="vector-main-menu-pinned-container"
	data-unpinned-container-id="vector-main-menu-unpinned-container"
>
	<div class="vector-pinnable-header-label">Main menu</div>
	<button class="vector-pinnable-header-toggle-button vector-pinnable-header-pin-button" data-event-name="pinnable-header.vector-main-menu.pin">move to sidebar</button>
	<button class="vector-pinnable-header-toggle-button vector-pinnable-header-unpin-button" data-event-name="pinnable-header.vector-main-menu.unpin">hide</button>
</div>

	
<div id="p-navigation" class="vector-menu mw-portlet mw-portlet-navigation"  >
	<div class="vector-menu-heading">
		Navigate
	</div>
	<div class="vector-menu-content">
		
		<ul class="vector-menu-content-list">
			
			<li id="n-mainpage-description" class="mw-list-item"><a href="/wiki/Main_Page" title="Visit the main page [z]" accesskey="z"><span>Main page</span></a></li><li id="n-welcome" class="mw-list-item"><a href="/wiki/Commons:Welcome"><span>Welcome</span></a></li><li id="n-portal" class="mw-list-item"><a href="/wiki/Commons:Community_portal" title="About the project, what you can do, where to find things"><span>Community portal</span></a></li><li id="n-village-pump" class="mw-list-item"><a href="/wiki/Commons:Village_pump"><span>Village pump</span></a></li><li id="n-help" class="mw-list-item"><a href="/wiki/Special:MyLanguage/Help:Contents" title="The place to find out"><span>Help center</span></a></li>
		</ul>
		
	</div>
</div>

	
<div id="p-participate" class="vector-menu mw-portlet mw-portlet-participate"  >
	<div class="vector-menu-heading">
		Participate
	</div>
	<div class="vector-menu-content">
		
		<ul class="vector-menu-content-list">
			
			<li id="n-uploadbtn" class="mw-list-item"><a href="/wiki/Special:UploadWizard"><span>Upload file</span></a></li><li id="n-recentchanges" class="mw-list-item"><a href="/wiki/Special:RecentChanges" title="A list of recent changes in the wiki [r]" accesskey="r"><span>Recent changes</span></a></li><li id="n-latestfiles" class="mw-list-item"><a href="/wiki/Special:NewFiles"><span>Latest files</span></a></li><li id="n-randomimage" class="mw-list-item"><a href="/wiki/Special:Random/File" title="Load a random file [x]" accesskey="x"><span>Random file</span></a></li><li id="n-contact" class="mw-list-item"><a href="/wiki/Commons:Contact_us"><span>Contact us</span></a></li><li id="n-specialpages" class="mw-list-item"><a href="/wiki/Special:SpecialPages"><span>Special pages</span></a></li>
		</ul>
		
	</div>
</div>

	
<div id="vector-main-menu" class="vector-menu "  >
	<div class="vector-menu-heading">
		
	</div>
	<div class="vector-menu-content">
		
		<ul class="vector-menu-content-list">
			
			
		</ul>
		
	</div>
</div>

</div>

				</div>

	</div>
</div>

		</nav>
			
<a href="/wiki/Main_Page" class="mw-logo">
	<img class="mw-logo-icon" src="/static/images/icons/commonswiki.svg" alt="" aria-hidden="true" height="50" width="50">
	<span class="mw-logo-container skin-invert">
		<img class="mw-logo-wordmark" alt="Wikimedia Commons" src="/static/images/mobile/copyright/commonswiki-wordmark.svg" style="width: 7.1875em; height: 2em;">
	</span>
</a>

		</div>
		<div class="vector-header-end">
			
<div id="p-search" role="search" class="vector-search-box-vue  vector-search-box-collapses vector-search-box">
	<a href="/wiki/Special:MediaSearch" class="cdx-button cdx-button--fake-button cdx-button--fake-button--enabled cdx-button--weight-quiet cdx-button--icon-only search-toggle" title="Search Wikimedia Commons [f]" accesskey="f"><span class="vector-icon mw-ui-icon-search mw-ui-icon-wikimedia-search"></span>

<span>Search</span>
	</a>
	<div class="vector-typeahead-search-container">
		<div class="cdx-typeahead-search">
			<form action="/w/index.php" id="searchform" class="cdx-search-input cdx-search-input--has-end-button">
				<div id="simpleSearch" class="cdx-search-input__input-wrapper"  data-search-loc="header-moved">
					<div class="cdx-text-input cdx-text-input--has-start-icon">
						<input
							class="cdx-text-input__input mw-searchInput" autocomplete="off"
							 type="search" name="search" placeholder="Search Wikimedia Commons" aria-label="Search Wikimedia Commons" autocapitalize="sentences" spellcheck="false" title="Search Wikimedia Commons [f]" accesskey="f" id="searchInput"
							>
						<span class="cdx-text-input__icon cdx-text-input__start-icon"></span>
					</div>
					<input type="hidden" name="title" value="Special:MediaSearch">
				</div>
				<button class="cdx-button cdx-search-input__end-button">Search</button>
			</form>
		</div>
	</div>
</div>

			<nav class="vector-user-links vector-user-links-wide" aria-label="Personal tools">
	<div class="vector-user-links-main">
	
<div id="p-vector-user-menu-preferences" class="vector-menu mw-portlet"  >
	<div class="vector-menu-content">
		
		<ul class="vector-menu-content-list">
			<li id="ca-uls" class="mw-list-item active user-links-collapsible-item"><a data-mw="interface" href="#" class="uls-trigger cdx-button cdx-button--fake-button cdx-button--fake-button--enabled cdx-button--weight-quiet"><span class="vector-icon mw-ui-icon-wikimedia-language mw-ui-icon-wikimedia-wikimedia-language"></span>

<span>English</span></a>
</li>

			
		</ul>
		
	</div>
</div>

	
<div id="p-vector-user-menu-userpage" class="vector-menu mw-portlet emptyPortlet"  >
	<div class="vector-menu-content">
		
		<ul class="vector-menu-content-list">
			
			
		</ul>
		
	</div>
</div>

	<nav class="vector-appearance-landmark" aria-label="Appearance">
		
<div id="vector-appearance-dropdown" class="vector-dropdown "  title="Change the appearance of the page&#039;s font size, width, and color" >
	<input type="checkbox" id="vector-appearance-dropdown-checkbox" role="button" aria-haspopup="true" data-event-name="ui.dropdown-vector-appearance-dropdown" class="vector-dropdown-checkbox "  aria-label="Appearance"  >
	<label id="vector-appearance-dropdown-label" for="vector-appearance-dropdown-checkbox" class="vector-dropdown-label cdx-button cdx-button--fake-button cdx-button--fake-button--enabled cdx-button--weight-quiet cdx-button--icon-only " aria-hidden="true"  ><span class="vector-icon mw-ui-icon-appearance mw-ui-icon-wikimedia-appearance"></span>

<span class="vector-dropdown-label-text">Appearance</span>
	</label>
	<div class="vector-dropdown-content">


			<div id="vector-appearance-unpinned-container" class="vector-unpinned-container">
				
			</div>
		
	</div>
</div>

	</nav>
	
<div id="p-vector-user-menu-notifications" class="vector-menu mw-portlet emptyPortlet"  >
	<div class="vector-menu-content">
		
		<ul class="vector-menu-content-list">
			
			
		</ul>
		
	</div>
</div>

	
<div id="p-vector-user-menu-overflow" class="vector-menu mw-portlet"  >
	<div class="vector-menu-content">
		
		<ul class="vector-menu-content-list">
			<li id="pt-sitesupport-2" class="user-links-collapsible-item mw-list-item user-links-collapsible-item"><a data-mw="interface" href="https://donate.wikimedia.org/?wmf_source=donate&amp;wmf_medium=sidebar&amp;wmf_campaign=commons.wikimedia.org&amp;uselang=en" class=""><span>Donate</span></a>
</li>
<li id="pt-createaccount-2" class="user-links-collapsible-item mw-list-item user-links-collapsible-item"><a data-mw="interface" href="/w/index.php?title=Special:CreateAccount&amp;returnto=File%3AEntrance+to+Wollaton+Hall+Stable+Block+-+geograph.org.uk+-+919090.jpg" title="You are encouraged to create an account and log in; however, it is not mandatory" class=""><span>Create account</span></a>
</li>
<li id="pt-login-2" class="user-links-collapsible-item mw-list-item user-links-collapsible-item"><a data-mw="interface" href="/w/index.php?title=Special:UserLogin&amp;returnto=File%3AEntrance+to+Wollaton+Hall+Stable+Block+-+geograph.org.uk+-+919090.jpg" title="You are encouraged to log in; however, it is not mandatory [o]" accesskey="o" class=""><span>Log in</span></a>
</li>

			
		</ul>
		
	</div>
</div>

	</div>
	
<div id="vector-user-links-dropdown" class="vector-dropdown vector-user-menu vector-button-flush-right vector-user-menu-logged-out user-links-collapsible-item"  title="More options" >
	<input type="checkbox" id="vector-user-links-dropdown-checkbox" role="button" aria-haspopup="true" data-event-name="ui.dropdown-vector-user-links-dropdown" class="vector-dropdown-checkbox "  aria-label="Personal tools"  >
	<label id="vector-user-links-dropdown-label" for="vector-user-links-dropdown-checkbox" class="vector-dropdown-label cdx-button cdx-button--fake-button cdx-button--fake-button--enabled cdx-button--weight-quiet cdx-button--icon-only " aria-hidden="true"  ><span class="vector-icon mw-ui-icon-ellipsis mw-ui-icon-wikimedia-ellipsis"></span>

<span class="vector-dropdown-label-text">Personal tools</span>
	</label>
	<div class="vector-dropdown-content">


		
<div id="p-personal" class="vector-menu mw-portlet mw-portlet-personal user-links-collapsible-item"  title="User menu" >
	<div class="vector-menu-content">
		
		<ul class="vector-menu-content-list">
			
			<li id="pt-sitesupport" class="user-links-collapsible-item mw-list-item"><a href="https://donate.wikimedia.org/?wmf_source=donate&amp;wmf_medium=sidebar&amp;wmf_campaign=commons.wikimedia.org&amp;uselang=en"><span>Donate</span></a></li><li id="pt-createaccount" class="user-links-collapsible-item mw-list-item"><a href="/w/index.php?title=Special:CreateAccount&amp;returnto=File%3AEntrance+to+Wollaton+Hall+Stable+Block+-+geograph.org.uk+-+919090.jpg" title="You are encouraged to create an account and log in; however, it is not mandatory"><span class="vector-icon mw-ui-icon-userAdd mw-ui-icon-wikimedia-userAdd"></span> <span>Create account</span></a></li><li id="pt-login" class="user-links-collapsible-item mw-list-item"><a href="/w/index.php?title=Special:UserLogin&amp;returnto=File%3AEntrance+to+Wollaton+Hall+Stable+Block+-+geograph.org.uk+-+919090.jpg" title="You are encouraged to log in; however, it is not mandatory [o]" accesskey="o"><span class="vector-icon mw-ui-icon-logIn mw-ui-icon-wikimedia-logIn"></span> <span>Log in</span></a></li>
		</ul>
		
	</div>
</div>

	
	</div>
</div>

</nav>

		</div>
	</header>
</div>
<div class="mw-page-container">
	<div class="mw-page-container-inner">
		<div class="vector-sitenotice-container">
			<div id="siteNotice"><!-- CentralNotice --></div>
		</div>
		<div class="vector-column-start">
			<div class="vector-main-menu-container">
		<div id="mw-navigation">
			<nav id="mw-panel" class="vector-main-menu-landmark" aria-label="Site">
				<div id="vector-main-menu-pinned-container" class="vector-pinned-container">
				
				</div>
		</nav>
		</div>
	</div>
	<div class="vector-sticky-pinned-container">
				<nav id="mw-panel-toc" aria-label="Contents" data-event-name="ui.sidebar-toc" class="mw-table-of-contents-container vector-toc-landmark">
					<div id="vector-toc-pinned-container" class="vector-pinned-container">
					<div id="vector-toc" class="vector-toc vector-pinnable-element">
	<div
	class="vector-pinnable-header vector-toc-pinnable-header vector-pinnable-header-pinned"
	data-feature-name="toc-pinned"
	data-pinnable-element-id="vector-toc"
	
	
>
	<h2 class="vector-pinnable-header-label">Contents</h2>
	<button class="vector-pinnable-header-toggle-button vector-pinnable-header-pin-button" data-event-name="pinnable-header.vector-toc.pin">move to sidebar</button>
	<button class="vector-pinnable-header-toggle-button vector-pinnable-header-unpin-button" data-event-name="pinnable-header.vector-toc.unpin">hide</button>
</div>


	<ul class="vector-toc-contents" id="mw-panel-toc-list">
		<li id="toc-mw-content-text"
			class="vector-toc-list-item vector-toc-level-1">
			<a href="#" class="vector-toc-link">
				<div class="vector-toc-text">Beginning</div>
			</a>
		</li>
		<li id="toc-Summary"
		class="vector-toc-list-item vector-toc-level-1 vector-toc-list-item-expanded">
		<a class="vector-toc-link" href="#Summary">
			<div class="vector-toc-text">
				<span class="vector-toc-numb">1</span>
				<span>Summary</span>
			</div>
		</a>
		
		<ul id="toc-Summary-sublist" class="vector-toc-list">
		</ul>
	</li>
	<li id="toc-Licensing"
		class="vector-toc-list-item vector-toc-level-1 vector-toc-list-item-expanded">
		<a class="vector-toc-link" href="#Licensing">
			<div class="vector-toc-text">
				<span class="vector-toc-numb">2</span>
				<span>Licensing</span>
			</div>
		</a>
		
		<ul id="toc-Licensing-sublist" class="vector-toc-list">
		</ul>
	</li>
</ul>
</div>

					</div>
		</nav>
			</div>
		</div>
		<div class="mw-content-container">
			<main id="content" class="mw-body">
				<header class="mw-body-header vector-page-titlebar no-font-mode-scale">
					<nav aria-label="Contents" class="vector-toc-landmark">
						
<div id="vector-page-titlebar-toc" class="vector-dropdown vector-page-titlebar-toc vector-button-flush-left"  title="Table of Contents" >
	<input type="checkbox" id="vector-page-titlebar-toc-checkbox" role="button" aria-haspopup="true" data-event-name="ui.dropdown-vector-page-titlebar-toc" class="vector-dropdown-checkbox "  aria-label="Toggle the table of contents"  >
	<label id="vector-page-titlebar-toc-label" for="vector-page-titlebar-toc-checkbox" class="vector-dropdown-label cdx-button cdx-button--fake-button cdx-button--fake-button--enabled cdx-button--weight-quiet cdx-button--icon-only " aria-hidden="true"  ><span class="vector-icon mw-ui-icon-listBullet mw-ui-icon-wikimedia-listBullet"></span>

<span class="vector-dropdown-label-text">Toggle the table of contents</span>
	</label>
	<div class="vector-dropdown-content">


							<div id="vector-page-titlebar-toc-unpinned-container" class="vector-unpinned-container">
			</div>
		
	</div>
</div>

					</nav>
					<h1 id="firstHeading" class="firstHeading mw-first-heading"><span class="mw-page-title-namespace">File</span><span class="mw-page-title-separator">:</span><span class="mw-page-title-main">Entrance to Wollaton Hall Stable Block - geograph.org.uk - 919090.jpg</span></h1>
						<div class="mw-indicators">
		</div>
</header>
				<div class="vector-page-toolbar vector-feature-custom-font-size-clientpref--excluded">
					<div class="vector-page-toolbar-container">
						<div id="left-navigation">
							<nav aria-label="Namespaces">
								
<div id="p-associated-pages" class="vector-menu vector-menu-tabs mw-portlet mw-portlet-associated-pages"  >
	<div class="vector-menu-content">
		
		<ul class="vector-menu-content-list">
			
			<li id="ca-nstab-image" class="selected vector-tab-noicon mw-list-item"><a href="/wiki/File:Entrance_to_Wollaton_Hall_Stable_Block_-_geograph.org.uk_-_919090.jpg" title="View the file page [c]" accesskey="c"><span>File</span></a></li><li id="ca-talk" class="new vector-tab-noicon mw-list-item"><a href="/w/index.php?title=File_talk:Entrance_to_Wollaton_Hall_Stable_Block_-_geograph.org.uk_-_919090.jpg&amp;action=edit&amp;redlink=1" rel="discussion" class="new" title="Discussion about the content page (page does not exist) [t]" accesskey="t"><span>Discussion</span></a></li>
		</ul>
		
	</div>
</div>

								
<div id="vector-variants-dropdown" class="vector-dropdown emptyPortlet"  >
	<input type="checkbox" id="vector-variants-dropdown-checkbox" role="button" aria-haspopup="true" data-event-name="ui.dropdown-vector-variants-dropdown" class="vector-dropdown-checkbox " aria-label="Change language variant"   >
	<label id="vector-variants-dropdown-label" for="vector-variants-dropdown-checkbox" class="vector-dropdown-label cdx-button cdx-button--fake-button cdx-button--fake-button--enabled cdx-button--weight-quiet" aria-hidden="true"  ><span class="vector-dropdown-label-text">English</span>
	</label>
	<div class="vector-dropdown-content">


					
<div id="p-variants" class="vector-menu mw-portlet mw-portlet-variants emptyPortlet"  >
	<div class="vector-menu-content">
		
		<ul class="vector-menu-content-list">
			
			
		</ul>
		
	</div>
</div>

				
	</div>
</div>

							</nav>
						</div>
						<div id="right-navigation" class="vector-collapsible">
							<nav aria-label="Views">
								
<div id="p-views" class="vector-menu vector-menu-tabs mw-portlet mw-portlet-views"  >
	<div class="vector-menu-content">
		
		<ul class="vector-menu-content-list">
			
			<li id="ca-view" class="selected vector-tab-noicon mw-list-item"><a href="/wiki/File:Entrance_to_Wollaton_Hall_Stable_Block_-_geograph.org.uk_-_919090.jpg"><span>Read</span></a></li><li id="ca-edit" class="vector-tab-noicon mw-list-item"><a href="/w/index.php?title=File:Entrance_to_Wollaton_Hall_Stable_Block_-_geograph.org.uk_-_919090.jpg&amp;action=edit" title="Edit this page [e]" accesskey="e"><span>Edit</span></a></li><li id="ca-history" class="vector-tab-noicon mw-list-item"><a href="/w/index.php?title=File:Entrance_to_Wollaton_Hall_Stable_Block_-_geograph.org.uk_-_919090.jpg&amp;action=history" title="Past revisions of this page [h]" accesskey="h"><span>View history</span></a></li>
		</ul>
		
	</div>
</div>

							</nav>
				
							<nav class="vector-page-tools-landmark" aria-label="Page tools">
								
<div id="vector-page-tools-dropdown" class="vector-dropdown vector-page-tools-dropdown"  >
	<input type="checkbox" id="vector-page-tools-dropdown-checkbox" role="button" aria-haspopup="true" data-event-name="ui.dropdown-vector-page-tools-dropdown" class="vector-dropdown-checkbox "  aria-label="Tools"  >
	<label id="vector-page-tools-dropdown-label" for="vector-page-tools-dropdown-checkbox" class="vector-dropdown-label cdx-button cdx-button--fake-button cdx-button--fake-button--enabled cdx-button--weight-quiet" aria-hidden="true"  ><span class="vector-dropdown-label-text">Tools</span>
	</label>
	<div class="vector-dropdown-content">


									<div id="vector-page-tools-unpinned-container" class="vector-unpinned-container">
						
<div id="vector-page-tools" class="vector-page-tools vector-pinnable-element">
	<div
	class="vector-pinnable-header vector-page-tools-pinnable-header vector-pinnable-header-unpinned"
	data-feature-name="page-tools-pinned"
	data-pinnable-element-id="vector-page-tools"
	data-pinned-container-id="vector-page-tools-pinned-container"
	data-unpinned-container-id="vector-page-tools-unpinned-container"
>
	<div class="vector-pinnable-header-label">Tools</div>
	<button class="vector-pinnable-header-toggle-button vector-pinnable-header-pin-button" data-event-name="pinnable-header.vector-page-tools.pin">move to sidebar</button>
	<button class="vector-pinnable-header-toggle-button vector-pinnable-header-unpin-button" data-event-name="pinnable-header.vector-page-tools.unpin">hide</button>
</div>

	
<div id="p-cactions" class="vector-menu mw-portlet mw-portlet-cactions emptyPortlet vector-has-collapsible-items"  title="More options" >
	<div class="vector-menu-heading">
		Actions
	</div>
	<div class="vector-menu-content">
		
		<ul class="vector-menu-content-list">
			
			<li id="ca-more-view" class="selected vector-more-collapsible-item mw-list-item"><a href="/wiki/File:Entrance_to_Wollaton_Hall_Stable_Block_-_geograph.org.uk_-_919090.jpg"><span>Read</span></a></li><li id="ca-more-edit" class="vector-more-collapsible-item mw-list-item"><a href="/w/index.php?title=File:Entrance_to_Wollaton_Hall_Stable_Block_-_geograph.org.uk_-_919090.jpg&amp;action=edit" title="Edit this page [e]" accesskey="e"><span>Edit</span></a></li><li id="ca-more-history" class="vector-more-collapsible-item mw-list-item"><a href="/w/index.php?title=File:Entrance_to_Wollaton_Hall_Stable_Block_-_geograph.org.uk_-_919090.jpg&amp;action=history"><span>View history</span></a></li>
		</ul>
		
	</div>
</div>

<div id="p-tb" class="vector-menu mw-portlet mw-portlet-tb"  >
	<div class="vector-menu-heading">
		General
	</div>
	<div class="vector-menu-content">
		
		<ul class="vector-menu-content-list">
			
			<li id="t-whatlinkshere" class="mw-list-item"><a href="/wiki/Special:WhatLinksHere/File:Entrance_to_Wollaton_Hall_Stable_Block_-_geograph.org.uk_-_919090.jpg" title="A list of all wiki pages that link here [j]" accesskey="j"><span>What links here</span></a></li><li id="t-recentchangeslinked" class="mw-list-item"><a href="/wiki/Special:RecentChangesLinked/File:Entrance_to_Wollaton_Hall_Stable_Block_-_geograph.org.uk_-_919090.jpg" rel="nofollow" title="Recent changes in pages linked from this page [k]" accesskey="k"><span>Related changes</span></a></li><li id="t-permalink" class="mw-list-item"><a href="/w/index.php?title=File:Entrance_to_Wollaton_Hall_Stable_Block_-_geograph.org.uk_-_919090.jpg&amp;oldid=957737933" title="Permanent link to this revision of this page"><span>Permanent link</span></a></li><li id="t-info" class="mw-list-item"><a href="/w/index.php?title=File:Entrance_to_Wollaton_Hall_Stable_Block_-_geograph.org.uk_-_919090.jpg&amp;action=info" title="More information about this page"><span>Page information</span></a></li><li id="t-cite" class="mw-list-item"><a href="/w/index.php?title=Special:CiteThisPage&amp;page=File%3AEntrance_to_Wollaton_Hall_Stable_Block_-_geograph.org.uk_-_919090.jpg&amp;id=957737933&amp;wpFormIdentifier=titleform" title="Information on how to cite this page"><span>Cite this page</span></a></li><li id="t-urlshortener" class="mw-list-item"><a href="/w/index.php?title=Special:UrlShortener&amp;url=https%3A%2F%2Fcommons.wikimedia.org%2Fwiki%2FFile%3AEntrance_to_Wollaton_Hall_Stable_Block_-_geograph.org.uk_-_919090.jpg"><span>Get shortened URL</span></a></li><li id="t-urlshortener-qrcode" class="mw-list-item"><a href="/w/index.php?title=Special:QrCode&amp;url=https%3A%2F%2Fcommons.wikimedia.org%2Fwiki%2FFile%3AEntrance_to_Wollaton_Hall_Stable_Block_-_geograph.org.uk_-_919090.jpg"><span>Download QR code</span></a></li><li id="t-wb-concept-uri" class="mw-list-item"><a href="https://commons.wikimedia.org/entity/M13603419" title="URI that identifies the concept described by this Item"><span>Concept URI</span></a></li>
		</ul>
		
	</div>
</div>

<div id="p-electronpdfservice-sidebar-portlet-heading" class="vector-menu mw-portlet mw-portlet-electronpdfservice-sidebar-portlet-heading"  >
	<div class="vector-menu-heading">
		Print/export
	</div>
	<div class="vector-menu-content">
		
		<ul class="vector-menu-content-list">
			
			<li id="electron-print_pdf" class="mw-list-item"><a href="/w/index.php?title=Special:DownloadAsPdf&amp;page=File%3AEntrance_to_Wollaton_Hall_Stable_Block_-_geograph.org.uk_-_919090.jpg&amp;action=show-download-screen"><span>Download as PDF</span></a></li><li id="t-print" class="mw-list-item"><a href="javascript:print();" rel="alternate" title="Printable version of this page [p]" accesskey="p"><span>Printable version</span></a></li>
		</ul>
		
	</div>
</div>

<div id="p-wikibase-otherprojects" class="vector-menu mw-portlet mw-portlet-wikibase-otherprojects emptyPortlet"  >
	<div class="vector-menu-heading">
		In other projects
	</div>
	<div class="vector-menu-content">
		
		<ul class="vector-menu-content-list">
			
			
		</ul>
		
	</div>
</div>

</div>

									</div>
				
	</div>
</div>

							</nav>
						</div>
					</div>
				</div>
				<div class="vector-column-end no-font-mode-scale">
					<div class="vector-sticky-pinned-container">
						<nav class="vector-page-tools-landmark" aria-label="Page tools">
							<div id="vector-page-tools-pinned-container" class="vector-pinned-container">
				
							</div>
		</nav>
						<nav class="vector-appearance-landmark" aria-label="Appearance">
							<div id="vector-appearance-pinned-container" class="vector-pinned-container">
				<div id="vector-appearance" class="vector-appearance vector-pinnable-element">
	<div
	class="vector-pinnable-header vector-appearance-pinnable-header vector-pinnable-header-pinned"
	data-feature-name="appearance-pinned"
	data-pinnable-element-id="vector-appearance"
	data-pinned-container-id="vector-appearance-pinned-container"
	data-unpinned-container-id="vector-appearance-unpinned-container"
>
	<div class="vector-pinnable-header-label">Appearance</div>
	<button class="vector-pinnable-header-toggle-button vector-pinnable-header-pin-button" data-event-name="pinnable-header.vector-appearance.pin">move to sidebar</button>
	<button class="vector-pinnable-header-toggle-button vector-pinnable-header-unpin-button" data-event-name="pinnable-header.vector-appearance.unpin">hide</button>
</div>


</div>

							</div>
		</nav>
					</div>
				</div>
				<div id="bodyContent" class="vector-body" aria-labelledby="firstHeading" data-mw-ve-target-container>
					<div class="vector-body-before-content">
					
						<div id="siteSub" class="noprint">From Wikimedia Commons, the free media repository</div>
					</div>
					<div id="contentSub"><div id="mw-content-subtitle"></div></div>
					
					
					<div id="mw-content-text" class="mw-body-content"><ul id="filetoc" role="navigation"><li><a href="#file">File</a></li>
<li><a href="#filehistory">File history</a></li>
<li><a href="#filelinks">File usage on Commons</a></li>
<li><a href="#globalusage">File usage on other wikis</a></li>
<li><a href="#metadata">Metadata</a></li></ul><div class="fullImageLink" id="file"><a href="https://upload.wikimedia.org/wikipedia/commons/0/01/Entrance_to_Wollaton_Hall_Stable_Block_-_geograph.org.uk_-_919090.jpg"><img alt="File:Entrance to Wollaton Hall Stable Block - geograph.org.uk - 919090.jpg" src="https://upload.wikimedia.org/wikipedia/commons/thumb/0/01/Entrance_to_Wollaton_Hall_Stable_Block_-_geograph.org.uk_-_919090.jpg/388px-Entrance_to_Wollaton_Hall_Stable_Block_-_geograph.org.uk_-_919090.jpg?20110221224751" decoding="async" width="388" height="600" srcset="https://upload.wikimedia.org/wikipedia/commons/0/01/Entrance_to_Wollaton_Hall_Stable_Block_-_geograph.org.uk_-_919090.jpg?20110221224751 1.5x" data-file-width="414" data-file-height="640"></a><div class="mw-filepage-resolutioninfo">Size of this preview: <a href="https://upload.wikimedia.org/wikipedia/commons/thumb/0/01/Entrance_to_Wollaton_Hall_Stable_Block_-_geograph.org.uk_-_919090.jpg/388px-Entrance_to_Wollaton_Hall_Stable_Block_-_geograph.org.uk_-_919090.jpg" class="mw-thumbnail-link">388 × 600 pixels</a>. <span class="mw-filepage-other-resolutions">Other resolutions: <a href="https://upload.wikimedia.org/wikipedia/commons/thumb/0/01/Entrance_to_Wollaton_Hall_Stable_Block_-_geograph.org.uk_-_919090.jpg/250px-Entrance_to_Wollaton_Hall_Stable_Block_-_geograph.org.uk_-_919090.jpg" class="mw-thumbnail-link">155 × 240 pixels</a> | <a href="https://upload.wikimedia.org/wikipedia/commons/0/01/Entrance_to_Wollaton_Hall_Stable_Block_-_geograph.org.uk_-_919090.jpg" class="mw-thumbnail-link">414 × 640 pixels</a>.</span></div></div>
<div class="fullMedia"><bdi dir="ltr"><a href="https://upload.wikimedia.org/wikipedia/commons/0/01/Entrance_to_Wollaton_Hall_Stable_Block_-_geograph.org.uk_-_919090.jpg" class="internal" title="Entrance to Wollaton Hall Stable Block - geograph.org.uk - 919090.jpg">Original file</a></bdi> <span class="fileInfo">(414 × 640 pixels, file size: 58 KB, MIME type: <span class="mime-type">image/jpeg</span>)</span></div><div class='wbmi-tabs-container oo-ui-layout oo-ui-panelLayout'><div id='ooui-php-1' class='wbmi-tabs oo-ui-layout oo-ui-menuLayout oo-ui-menuLayout-static oo-ui-menuLayout-top oo-ui-menuLayout-showMenu oo-ui-indexLayout' data-ooui='{"_":"OO.ui.IndexLayout","classes":["wbmi-tabs"],"expanded":false,"menuPanel":{"tag":"ooui-php-2"},"contentPanel":{"tag":"ooui-php-3"},"autoFocus":false,"tabPanels":{"wikiTextPlusCaptions":{"tag":"ooui-php-4"},"statements":{"tag":"ooui-php-5"}},"tabSelectWidget":{"tag":"ooui-php-6"}}'><div aria-hidden='false' class='oo-ui-menuLayout-menu'><div id='ooui-php-2' class='oo-ui-layout oo-ui-panelLayout oo-ui-indexLayout-tabPanel' data-ooui='{"_":"OO.ui.PanelLayout","preserveContent":false,"expanded":false}'><div role='tablist' aria-multiselectable='false' tabindex='0' id='ooui-php-6' class='oo-ui-selectWidget oo-ui-selectWidget-unpressed oo-ui-widget oo-ui-widget-enabled oo-ui-tabSelectWidget oo-ui-tabSelectWidget-frameless' data-ooui='{"_":"OO.ui.TabSelectWidget","framed":false,"items":[{"tag":"ooui-php-7"},{"tag":"ooui-php-8"}]}'><div aria-selected='true' role='tab' id='ooui-php-7' class='oo-ui-widget oo-ui-widget-enabled oo-ui-labelElement oo-ui-optionWidget oo-ui-tabOptionWidget oo-ui-optionWidget-selected' data-ooui='{"_":"OO.ui.TabOptionWidget","selected":true,"label":"File information","data":"wikiTextPlusCaptions"}'><span class='oo-ui-labelElement-label'>File information</span></div><div aria-selected='false' role='tab' id='ooui-php-8' class='oo-ui-widget oo-ui-widget-enabled oo-ui-labelElement oo-ui-optionWidget oo-ui-tabOptionWidget' data-ooui='{"_":"OO.ui.TabOptionWidget","label":"Structured data","data":"statements"}'><span class='oo-ui-labelElement-label'>Structured data</span></div></div></div></div><div class='oo-ui-menuLayout-content'><div id='ooui-php-3' class='oo-ui-layout oo-ui-panelLayout oo-ui-stackLayout oo-ui-indexLayout-stackLayout' data-ooui='{"_":"OO.ui.StackLayout","preserveContent":false,"expanded":false,"items":[{"tag":"ooui-php-4"},{"tag":"ooui-php-5"}]}'><div role='tabpanel' id='ooui-php-4' class='wbmi-tab oo-ui-layout oo-ui-panelLayout oo-ui-panelLayout-scrollable oo-ui-tabPanelLayout oo-ui-tabPanelLayout-active' data-ooui='{"_":"OO.ui.TabPanelLayout","name":"wikiTextPlusCaptions","label":"File information","scrollable":true,"expanded":false,"classes":["wbmi-tab"]}'><h2 class="wbmi-captions-header">Captions</h2><div class='wbmi-entityview-captionsPanel oo-ui-layout oo-ui-panelLayout oo-ui-panelLayout-framed'><h3 class='wbmi-entityview-captions-header'>Captions</h3><div class='wbmi-entityview-caption oo-ui-layout oo-ui-horizontalLayout'><label class='wbmi-language-label oo-ui-widget oo-ui-widget-enabled oo-ui-labelElement-label oo-ui-labelElement oo-ui-labelWidget'>English</label><div lang='en' dir='ltr' class='wbmi-caption-value'>Entrance to Wollaton Hall Stable Block</div></div></div><div id="mw-imagepage-content"><div class="mw-content-ltr mw-parser-output" lang="en" dir="ltr"><div class="mw-heading mw-heading2"><h2 id="Summary">Summary</h2><span class="mw-editsection"><span class="mw-editsection-bracket">[</span><a href="/w/index.php?title=File:Entrance_to_Wollaton_Hall_Stable_Block_-_geograph.org.uk_-_919090.jpg&amp;action=edit&amp;section=1" title="Edit section: Summary"><span>edit</span></a><span class="mw-editsection-bracket">]</span></span></div>
<div class="hproduct commons-file-information-table">
<table class="fileinfotpl-type-information vevent" dir="ltr">

<tbody><tr>
<td id="fileinfotpl&#95;desc" class="fileinfo-paramfield" lang="en">Description<span class="summary fn" style="display:none">Entrance to Wollaton Hall Stable Block - geograph.org.uk - 919090.jpg</span></td>
<td class="description">
<div class="description en" dir="ltr" lang="en"><span class="language en" title="English"><b>English&#58; </b></span> Entrance to Wollaton Hall Stable Block The clock is actually showing the correct time.</div></td>
</tr>

<tr>
<td id="fileinfotpl&#95;date" class="fileinfo-paramfield" lang="en">Date</td>
<td lang="en">
<time class="dtstart" datetime="2008-08-12" lang="en" dir="ltr" style="white-space:nowrap">12 August 2008</time></td>
</tr>

<tr>
<td id="fileinfotpl&#95;src" class="fileinfo-paramfield" lang="en">Source</td>
<td>
From <a rel="nofollow" class="external text" href="https://www.geograph.org.uk/photo/919090">geograph.org.uk</a></td>
</tr>

<tr>
<td id="fileinfotpl&#95;aut" class="fileinfo-paramfield" lang="en">Author</td>
<td>
<a rel="nofollow" class="external text" href="https://www.geograph.org.uk/profile/9025">Oxymoron</a></td>
</tr>

<tr style="vertical-align: top"><td style="" class="fileinfo-paramfield">Attribution<br /><small>(<a href="/wiki/Commons:Credit_line" title="Commons:Credit line">required by the license</a>)</small><div style="display: none;">InfoField</div></td><td style="">Oxymoron&#160;/&#160;<i>Entrance to Wollaton Hall Stable Block</i>&#160;/&#160;<div class="plainlinks noprint" style="display:inline;"><a href="//creativecommons.org/licenses/by-sa/2.0/" class="extiw" title="creativecommons:by-sa/2.0/">CC BY-SA 2.0</a></div></td>
</tr><tr style="vertical-align: top"><td style="display:none;" class="fileinfo-paramfield fileinfotpl&#95;credit" id="fileinfotpl&#95;credit"><div style="display: none;">InfoField</div></td><td style="display:none;">Oxymoron&#160;/&#160;<i>Entrance to Wollaton Hall Stable Block</i></td>
</tr>
</tbody></table>
</div>
<table class="toccolours layouttemplate commons-file-information-table" style="width: 100%;" dir="ltr" lang="en">
<tbody><tr><th class="type fileinfo-paramfield">Camera location</th><td style="border:none;"><span class="plainlinks"><span class="plainlinksneverexpand"><a class="external text" href="https://geohack.toolforge.org/geohack.php?pagename=File:Entrance_to_Wollaton_Hall_Stable_Block_-_geograph.org.uk_-_919090.jpg&amp;params=052.947070_N_-001.210400_E_globe:Earth_type:camera_source:geograph-osgb36(SK53153914)_heading:315.00&amp;language=en">52°&#160;56′&#160;49″&#160;N, 1°&#160;12′&#160;37″&#160;W</a></span></span>&#160;&#160;<span title="315°"><span typeof="mw:File"><span><img alt="Heading=315°" src="https://upload.wikimedia.org/wikipedia/commons/thumb/1/15/Compass-icon_bb_NW.svg/40px-Compass-icon_bb_NW.svg.png" decoding="async" width="25" height="30" class="mw-file-element" srcset="https://upload.wikimedia.org/wikipedia/commons/thumb/1/15/Compass-icon_bb_NW.svg/60px-Compass-icon_bb_NW.svg.png 2x" data-file-width="1600" data-file-height="1900" /></span></span></span>&#160;<a class="mw-kartographer-maplink no-icon" data-mw-kartographer="maplink" data-style="osm-intl" href="/wiki/Special:Map/13/52.94707/-1.2104/en" data-zoom="13" data-lat="52.94707" data-lon="-1.2104" data-overlays="[&quot;_7e26bd2234d48219d2e3702845677ccad40ef07e&quot;]"><span typeof="mw:File"><span title="Kartographer map based on OpenStreetMap."><img alt="Kartographer map based on OpenStreetMap." src="https://upload.wikimedia.org/wikipedia/commons/thumb/b/b0/Openstreetmap_logo.svg/20px-Openstreetmap_logo.svg.png" decoding="async" width="20" height="20" class="mw-file-element" srcset="https://upload.wikimedia.org/wikipedia/commons/thumb/b/b0/Openstreetmap_logo.svg/40px-Openstreetmap_logo.svg.png 1.5x" data-file-width="256" data-file-height="256" /></span></span></a></td><td style="border:none;">View this and other nearby images on: <a class="external text" href="https://wikimap.toolforge.org/?wp=false&amp;cluster=false&amp;zoom=16&amp;lat=052.947070&amp;lon=-001.210400">OpenStreetMap</a></td><td style="border:none;"><span class="skin-invert" typeof="mw:File"><a href="/wiki/Commons:Geocoding" title="Commons:Geocoding"><img alt="info" src="https://upload.wikimedia.org/wikipedia/commons/thumb/6/69/OOjs_UI_icon_help.svg/20px-OOjs_UI_icon_help.svg.png" decoding="async" width="18" height="18" class="mw-file-element" srcset="https://upload.wikimedia.org/wikipedia/commons/thumb/6/69/OOjs_UI_icon_help.svg/27px-OOjs_UI_icon_help.svg.png 1.5x, https://upload.wikimedia.org/wikipedia/commons/thumb/6/69/OOjs_UI_icon_help.svg/36px-OOjs_UI_icon_help.svg.png 2x" data-file-width="24" data-file-height="24" /></a></span><span class="geo" style="display:none"> 52.947070;   -1.210400</span></td></tr>
</tbody></table>
<table class="toccolours layouttemplate commons-file-information-table" style="width: 100%;" dir="ltr" lang="en">
<tbody><tr><th class="type fileinfo-paramfield">Object location</th><td style="border:none;"><span class="plainlinks"><span class="plainlinksneverexpand"><a class="external text" href="https://geohack.toolforge.org/geohack.php?pagename=File:Entrance_to_Wollaton_Hall_Stable_Block_-_geograph.org.uk_-_919090.jpg&amp;params=052.947610_N_-001.211000_E_globe:Earth_class:object_type:object_source:geograph-osgb36(SK53113920)_heading:315.00&amp;language=en">52°&#160;56′&#160;51″&#160;N, 1°&#160;12′&#160;40″&#160;W</a></span></span>&#160;&#160;<span title="315°"><span typeof="mw:File"><span><img alt="Heading=315°" src="https://upload.wikimedia.org/wikipedia/commons/thumb/1/15/Compass-icon_bb_NW.svg/40px-Compass-icon_bb_NW.svg.png" decoding="async" width="25" height="30" class="mw-file-element" srcset="https://upload.wikimedia.org/wikipedia/commons/thumb/1/15/Compass-icon_bb_NW.svg/60px-Compass-icon_bb_NW.svg.png 2x" data-file-width="1600" data-file-height="1900" /></span></span></span>&#160;<a class="mw-kartographer-maplink no-icon" data-mw-kartographer="maplink" data-style="osm-intl" href="/wiki/Special:Map/13/52.94761/-1.211/en" data-zoom="13" data-lat="52.94761" data-lon="-1.211" data-overlays="[&quot;_cf099a943dfb7c8064f17809dfe1ae304e2014ed&quot;]"><span typeof="mw:File"><span title="Kartographer map based on OpenStreetMap."><img alt="Kartographer map based on OpenStreetMap." src="https://upload.wikimedia.org/wikipedia/commons/thumb/b/b0/Openstreetmap_logo.svg/20px-Openstreetmap_logo.svg.png" decoding="async" width="20" height="20" class="mw-file-element" srcset="https://upload.wikimedia.org/wikipedia/commons/thumb/b/b0/Openstreetmap_logo.svg/40px-Openstreetmap_logo.svg.png 1.5x" data-file-width="256" data-file-height="256" /></span></span></a></td><td style="border:none;">View this and other nearby images on: <a class="external text" href="https://wikimap.toolforge.org/?wp=false&amp;cluster=false&amp;zoom=16&amp;lat=052.947610&amp;lon=-001.211000">OpenStreetMap</a></td><td style="border:none;"><span class="skin-invert" typeof="mw:File"><a href="/wiki/Commons:Geocoding" title="Commons:Geocoding"><img alt="info" src="https://upload.wikimedia.org/wikipedia/commons/thumb/6/69/OOjs_UI_icon_help.svg/20px-OOjs_UI_icon_help.svg.png" decoding="async" width="18" height="18" class="mw-file-element" srcset="https://upload.wikimedia.org/wikipedia/commons/thumb/6/69/OOjs_UI_icon_help.svg/27px-OOjs_UI_icon_help.svg.png 1.5x, https://upload.wikimedia.org/wikipedia/commons/thumb/6/69/OOjs_UI_icon_help.svg/36px-OOjs_UI_icon_help.svg.png 2x" data-file-width="24" data-file-height="24" /></a></span><span class="geo" style="display:none"> 52.947610;   -1.211000</span></td></tr>
</tbody></table>
<div class="mw-heading mw-heading2"><h2 id="Licensing">Licensing</h2><span class="mw-editsection"><span class="mw-editsection-bracket">[</span><a href="/w/index.php?title=File:Entrance_to_Wollaton_Hall_Stable_Block_-_geograph.org.uk_-_919090.jpg&amp;action=edit&amp;section=2" title="Edit section: Licensing"><span>edit</span></a><span class="mw-editsection-bracket">]</span></span></div>
<table cellspacing="8" cellpadding="0" style="width:100%;clear:both;text-align:center;margin:0.5em auto;background-color:var(--background-color-interactive-subtle,#f9f9f9);color: inherit;border:2px solid var(--border-color-muted,#e0e0e0);" dir="ltr" lang="en" class="layouttemplate partnershiptemplate" role="presentation">
<tbody><tr>
<td><span typeof="mw:File"><a href="/wiki/File:Geograph_depth_small.png" class="mw-file-description"><img src="https://upload.wikimedia.org/wikipedia/commons/thumb/2/2f/Geograph_depth_small.png/60px-Geograph_depth_small.png" decoding="async" width="50" height="71" class="mw-file-element" srcset="https://upload.wikimedia.org/wikipedia/commons/thumb/2/2f/Geograph_depth_small.png/120px-Geograph_depth_small.png 1.5x" data-file-width="120" data-file-height="170" /></a></span>
</td>
<td><div lang="en" dir="ltr" class="description en" style="display:inline;">This image was taken from the <a href="/wiki/Commons:Geograph_Britain_and_Ireland" title="Commons:Geograph Britain and Ireland">Geograph project</a> collection.  See <a rel="nofollow" class="external text" href="//www.geograph.org.uk/photo/919090">this photograph's page</a> on the Geograph website for the photographer's contact details. The copyright on this image is owned by <b>Oxymoron</b> and is licensed for reuse under the <a href="/wiki/Creative_Commons" class="mw-redirect" title="Creative Commons">Creative Commons</a> Attribution-ShareAlike 2.0 license.</div>
</td></tr></tbody></table>
<div class="responsive-license-cc layouttemplate licensetpl" dir="ltr" lang="en"><div class="rlicense-icons"><span class="skin-invert" typeof="mw:File"><span title="w:en:Creative Commons"><img alt="w:en:Creative Commons" src="https://upload.wikimedia.org/wikipedia/commons/thumb/7/79/CC_some_rights_reserved.svg/120px-CC_some_rights_reserved.svg.png" decoding="async" width="90" height="36" class="mw-file-element" srcset="https://upload.wikimedia.org/wikipedia/commons/thumb/7/79/CC_some_rights_reserved.svg/250px-CC_some_rights_reserved.svg.png 1.5x" data-file-width="744" data-file-height="300" /></span></span><br />
<span class="skin-invert" typeof="mw:File"><span title="attribution"><img alt="attribution" src="https://upload.wikimedia.org/wikipedia/commons/thumb/1/11/Cc-by_new_white.svg/40px-Cc-by_new_white.svg.png" decoding="async" width="24" height="24" class="mw-file-element" srcset="https://upload.wikimedia.org/wikipedia/commons/thumb/1/11/Cc-by_new_white.svg/60px-Cc-by_new_white.svg.png 2x" data-file-width="64" data-file-height="64" /></span></span> <span class="skin-invert" typeof="mw:File"><span title="share alike"><img alt="share alike" src="https://upload.wikimedia.org/wikipedia/commons/thumb/d/df/Cc-sa_white.svg/40px-Cc-sa_white.svg.png" decoding="async" width="24" height="24" class="mw-file-element" srcset="https://upload.wikimedia.org/wikipedia/commons/thumb/d/df/Cc-sa_white.svg/60px-Cc-sa_white.svg.png 2x" data-file-width="64" data-file-height="64" /></span></span></div><div class="rlicense-text"><div class="rlicense-declaration">This file is licensed under the <a href="https://en.wikipedia.org/wiki/en:Creative_Commons" class="extiw" title="w:en:Creative Commons">Creative Commons</a> <a href="//creativecommons.org/licenses/by-sa/2.0/deed.en" class="extiw" title="creativecommons:by-sa/2.0/deed.en">Attribution-Share Alike 2.0 Generic</a> license.</div><div class="rlicense-attr" style="font-weight: bold;">Attribution: <div style="display:inline;font-size:larger;" class="licensetpl&#95;attr">Oxymoron</div></div><div class="rlicense-desc" style="text-align:start;" lang="en">
<dl><dd>You are free:
<ul><li><b>to share</b> – to copy, distribute and transmit the work</li>
<li><b>to remix</b> – to adapt the work</li></ul></dd>
<dd>Under the following conditions:
<ul><li><b>attribution</b> – You must give appropriate credit, provide a link to the license, and indicate if changes were made. You may do so in any reasonable manner, but not in any way that suggests the licensor endorses you or your use.</li>
<li><b>share alike</b> – If you remix, transform, or build upon the material, you must distribute your contributions under the <a href="https://creativecommons.org/share-your-work/licensing-considerations/compatible-licenses" class="extiw" title="ccorg:share-your-work/licensing-considerations/compatible-licenses">same or compatible license</a> as the original.</li></ul></dd></dl></div><span class="licensetpl&#95;link" style="display:none;">https://creativecommons.org/licenses/by-sa/2.0</span><span class="licensetpl&#95;short" style="display:none;">CC BY-SA 2.0 </span><span class="licensetpl&#95;long" style="display:none;">Creative Commons Attribution-Share Alike 2.0 </span><span class="licensetpl&#95;link&#95;req" style="display:none;">true</span><span class="licensetpl&#95;attr&#95;req" style="display:none;">true</span></div></div>
<!-- 
NewPP limit report
Parsed by mw‐web.eqiad.main‐7bb5ff66d9‐lm92q
Cached time: 20251125192513
Cache expiry: 2592000
Reduced expiry: false
Complications: []
CPU time usage: 0.145 seconds
Real time usage: 0.184 seconds
Preprocessor visited node count: 779/1000000
Revision size: 916/2097152 bytes
Post‐expand include size: 21612/2097152 bytes
Template argument size: 2714/2097152 bytes
Highest expansion depth: 11/100
Expensive parser function count: 1/500
Unstrip recursion depth: 0/20
Unstrip post‐expand size: 1552/5000000 bytes
Lua time usage: 0.069/10.000 seconds
Lua memory usage: 2302240/52428800 bytes
Number of Wikibase entities loaded: 1/400
-->
<!--
Transclusion expansion time report (%,ms,calls,template)
100.00%  159.470      1 -total
 46.21%   73.685      1 Template:Information
 31.49%   50.224      1 Template:Geograph
 16.89%   26.938      1 Template:Location
 10.05%   16.019     10 Template:SDC_statement_exist
  8.36%   13.326      1 Template:Cc-by-sa-2.0
  8.27%   13.190      1 Template:Credit_line
  6.70%   10.689      2 Template:Information_field
  6.13%    9.774      1 Template:Cc-by-sa-layout
  5.05%    8.053      1 Template:Object_location
-->

<!-- Saved in parser cache with key commonswiki:pcache:13603419:|#|:idhash:wb=3!wbMobile=0 and timestamp 20251125192513 and revision id 957737933. Rendering was triggered because: page_view
 -->
</div></div><h2 id="filehistory">File history</h2>
<div id="mw-imagepage-section-filehistory">
<p>Click on a date/time to view the file as it appeared at that time.
</p>
<table class="wikitable filehistory">
<tr><th></th><th>Date/Time</th><th>Thumbnail</th><th>Dimensions</th><th>User</th><th>Comment</th></tr>
<tr><td>current</td><td class="filehistory-selected" style="white-space: nowrap;"><a href="https://upload.wikimedia.org/wikipedia/commons/0/01/Entrance_to_Wollaton_Hall_Stable_Block_-_geograph.org.uk_-_919090.jpg">22:47, 21 February 2011</a></td><td><a href="https://upload.wikimedia.org/wikipedia/commons/0/01/Entrance_to_Wollaton_Hall_Stable_Block_-_geograph.org.uk_-_919090.jpg"><img alt="Thumbnail for version as of 22:47, 21 February 2011" src="https://upload.wikimedia.org/wikipedia/commons/thumb/0/01/Entrance_to_Wollaton_Hall_Stable_Block_-_geograph.org.uk_-_919090.jpg/120px-Entrance_to_Wollaton_Hall_Stable_Block_-_geograph.org.uk_-_919090.jpg?20110221224751" decoding="async" loading="lazy" width="77" height="120" data-file-width="414" data-file-height="640"></a></td><td>414 × 640 <span style="white-space: nowrap;">(58 KB)</span></td><td><a href="/wiki/User:GeographBot" class="mw-userlink" title="User:GeographBot"><bdi>GeographBot</bdi></a><span style="white-space: nowrap;"> <span class="mw-usertoollinks">(<a href="/wiki/User_talk:GeographBot" class="mw-redirect mw-usertoollinks-talk" title="User talk:GeographBot">talk</a> | <a href="/wiki/Special:Contributions/GeographBot" class="mw-usertoollinks-contribs" title="Special:Contributions/GeographBot">contribs</a>)</span></span></td><td dir="ltr">== {{int:filedesc}} == {{Information |description={{en|1=Entrance to Wollaton Hall Stable Block The clock is actually showing the correct time.}} |date=2008-08-12 |source=From [http://www.geograph.org.uk/photo/919090 geograph.org.uk] |author=[http://www.g</td></tr>
</table>

</div>
<div class="mw-imagepage-upload-links"><p id="mw-imagepage-upload-disallowed">You cannot overwrite this file.</p></div><h2 id="filelinks">File usage on Commons</h2>
<div id='mw-imagepage-section-linkstoimage'>
<p>The following page uses this file:
</p><ul class="mw-imagepage-linkstoimage">
<li class="mw-imagepage-linkstoimage-ns14"><a href="/wiki/Category:Nottingham_Industrial_Museum" title="Category:Nottingham Industrial Museum">Category:Nottingham Industrial Museum</a></li>
</ul>
</div>
<h2 id="globalusage">File usage on other wikis</h2>
<div id="mw-imagepage-section-globalusage"><p>The following other wikis use this file:
</p><ul class="plainlinks"><li class='mw-gu-onwiki-en_wikivoyage_org'>Usage on en.wikivoyage.org
<ul>	<li><a class="external" href="https://en.wikivoyage.org/wiki/Nottingham">Nottingham</a></li>
</ul></li>
<li class='mw-gu-onwiki-he_wikivoyage_org'>Usage on he.wikivoyage.org
<ul>	<li><a class="external" href="https://he.wikivoyage.org/wiki/%D7%A0%D7%95%D7%98%D7%99%D7%A0%D7%92%D7%94%D7%90%D7%9D">נוטינגהאם</a></li>
</ul></li>
<li class='mw-gu-onwiki-it_wikivoyage_org'>Usage on it.wikivoyage.org
<ul>	<li><a class="external" href="https://it.wikivoyage.org/wiki/Nottingham">Nottingham</a></li>
</ul></li>
<li class='mw-gu-onwiki-www_wikidata_org'>Usage on www.wikidata.org
<ul>	<li><a class="external" href="https://www.wikidata.org/wiki/Q17015910">Q17015910</a></li>
</ul></li>
</ul>
</div><h2 id="metadata">Metadata</h2>
<div class="mw-imagepage-section-metadata"><p>This file contains additional information such as Exif metadata which may have been added by the digital camera, scanner, or software program used to create or digitize it. If the file has been modified from its original state, some details such as the timestamp may not fully reflect those of the original file. The timestamp is only as accurate as the clock in the camera, and it may be completely wrong.</p><table id="mw&#95;metadata" class="mw&#95;metadata collapsed">
<tbody><tr class="exif-&#95;error mw-metadata-collapsible"><th>&#95;error</th><td>0</td></tr></tbody></table>
</div><noscript><img src="https://commons.wikimedia.org/wiki/Special:CentralAutoLogin/start?useformat=desktop&amp;type=1x1&amp;usesul3=1" alt="" width="1" height="1" style="border: none; position: absolute;"></noscript></div><div role='tabpanel' aria-hidden='true' id='ooui-php-5' class='wbmi-tab oo-ui-layout oo-ui-panelLayout oo-ui-panelLayout-scrollable oo-ui-tabPanelLayout oo-ui-element-hidden' data-ooui='{"_":"OO.ui.TabPanelLayout","name":"statements","label":"Structured data","scrollable":true,"expanded":false,"classes":["wbmi-tab"]}'><h2 class="wbmi-structured-data-header">Structured data</h2><div id='P180' data-mw-property='P180' data-mw-statements='[{"mainsnak":{"snaktype":"value","property":"P180","hash":"8172f40b3f8b9d0deac47336a70573ba7c7a6e46","datavalue":{"value":{"entity-type":"item","numeric-id":350723,"id":"Q350723"},"type":"wikibase-entityid"}},"type":"statement","id":"M13603419$F3347AB5-E060-4CF6-93F1-B161C31BA2EA","rank":"normal"},{"mainsnak":{"snaktype":"value","property":"P180","hash":"55ff0e57c481c4041d61b6a791149c82921fea25","datavalue":{"value":{"entity-type":"item","numeric-id":21885994,"id":"Q21885994"},"type":"wikibase-entityid"}},"type":"statement","id":"M13603419$DD8033A2-37F1-4BD7-BF6C-C62EF1567B14","rank":"normal"}]' data-mw-formatvalue='{"{\"value\":{\"entity-type\":\"property\",\"numeric-id\":180,\"id\":\"P180\"},\"type\":\"wikibase-entityid\"}":{"text\/html":{"en":{"":"&lt;a target=\"_blank\" title=\"d:Special:EntityPage\/P180\" href=\"https:\/\/www.wikidata.org\/wiki\/Special:EntityPage\/P180\"&gt;depicts&lt;\/a&gt;"}},"text\/plain":{"en":{"":"depicts"}}},"{\"value\":{\"entity-type\":\"item\",\"numeric-id\":350723,\"id\":\"Q350723\"},\"type\":\"wikibase-entityid\"}":{"text\/html":{"en":{"P180":"&lt;a target=\"_blank\" title=\"d:Special:EntityPage\/Q350723\" href=\"https:\/\/www.wikidata.org\/wiki\/Special:EntityPage\/Q350723\"&gt;country park&lt;\/a&gt;"}},"text\/plain":{"en":{"P180":"country park"}}},"{\"value\":{\"entity-type\":\"item\",\"numeric-id\":21885994,\"id\":\"Q21885994\"},\"type\":\"wikibase-entityid\"}":{"text\/html":{"en":{"P180":"&lt;a target=\"_blank\" title=\"d:Special:EntityPage\/Q21885994\" href=\"https:\/\/www.wikidata.org\/wiki\/Special:EntityPage\/Q21885994\"&gt;City of Nottingham&lt;\/a&gt;"}},"text\/plain":{"en":{"P180":"City of Nottingham"}}}}' class='wbmi-entityview-statementsGroup wbmi-entityview-statementsGroup-P180 oo-ui-layout oo-ui-panelLayout oo-ui-panelLayout-framed'><div class='wbmi-statements-widget'><div class='wbmi-statement-header'><div class='wbmi-entity-data'><div class='wbmi-entity-title'><h3 class='wbmi-statements-title'>Items portrayed in this file</h3><h4 class='wbmi-entity-label'><bdi><a target="_blank" title="d:Special:EntityPage/P180" href="https://www.wikidata.org/wiki/Special:EntityPage/P180">depicts</a></bdi></h4></div></div></div><div class='wbmi-content-items-group'><div class='wbmi-item wbmi-item-read'><div class='wbmi-item-container'><div class='wbmi-entity-header'><div class='wbmi-entity-data'><div class='wbmi-entity-title'><h4 class='wbmi-entity-label'><bdi><a target="_blank" title="d:Special:EntityPage/Q350723" href="https://www.wikidata.org/wiki/Special:EntityPage/Q350723">country park</a></bdi></h4></div></div></div></div></div><div class='wbmi-item wbmi-item-read'><div class='wbmi-item-container'><div class='wbmi-entity-header'><div class='wbmi-entity-data'><div class='wbmi-entity-title'><h4 class='wbmi-entity-label'><bdi><a target="_blank" title="d:Special:EntityPage/Q21885994" href="https://www.wikidata.org/wiki/Special:EntityPage/Q21885994">City of Nottingham</a></bdi></h4></div></div></div></div></div></div></div></div><div id='P170' data-mw-property='P170' data-mw-statements='[{"mainsnak":{"snaktype":"somevalue","property":"P170","hash":"d3550e860f988c6675fff913440993f58f5c40c5"},"type":"statement","qualifiers":{"P3831":[{"snaktype":"value","property":"P3831","hash":"c5e04952fd00011abf931be1b701f93d9e6fa5d7","datavalue":{"value":{"entity-type":"item","numeric-id":33231,"id":"Q33231"},"type":"wikibase-entityid"}}],"P2699":[{"snaktype":"value","property":"P2699","hash":"1695109783176f167963d67afd3e014b9db2a5b9","datavalue":{"value":"https:\/\/www.geograph.org.uk\/profile\/9025","type":"string"}}],"P2093":[{"snaktype":"value","property":"P2093","hash":"3dfcf567bb045aedb6623e8ea894e46cd66d9c10","datavalue":{"value":"Oxymoron","type":"string"}}]},"qualifiers-order":["P3831","P2699","P2093"],"id":"M13603419$99EDC98F-0AFF-4643-A730-7D021268A524","rank":"normal"}]' data-mw-formatvalue='{"{\"value\":{\"entity-type\":\"property\",\"numeric-id\":170,\"id\":\"P170\"},\"type\":\"wikibase-entityid\"}":{"text\/html":{"en":{"":"&lt;a target=\"_blank\" title=\"d:Special:EntityPage\/P170\" href=\"https:\/\/www.wikidata.org\/wiki\/Special:EntityPage\/P170\"&gt;creator&lt;\/a&gt;"}},"text\/plain":{"en":{"":"creator"}}},"{\"value\":{\"entity-type\":\"property\",\"numeric-id\":3831,\"id\":\"P3831\"},\"type\":\"wikibase-entityid\"}":{"text\/html":{"en":{"":"&lt;a target=\"_blank\" title=\"d:Special:EntityPage\/P3831\" href=\"https:\/\/www.wikidata.org\/wiki\/Special:EntityPage\/P3831\"&gt;object of statement has role&lt;\/a&gt;"}},"text\/plain":{"en":{"":"object of statement has role"}}},"{\"value\":{\"entity-type\":\"item\",\"numeric-id\":33231,\"id\":\"Q33231\"},\"type\":\"wikibase-entityid\"}":{"text\/html":{"en":{"P3831":"&lt;a target=\"_blank\" title=\"d:Special:EntityPage\/Q33231\" href=\"https:\/\/www.wikidata.org\/wiki\/Special:EntityPage\/Q33231\"&gt;photographer&lt;\/a&gt;"}},"text\/plain":{"en":{"P3831":"photographer"}}},"{\"value\":{\"entity-type\":\"property\",\"numeric-id\":2699,\"id\":\"P2699\"},\"type\":\"wikibase-entityid\"}":{"text\/html":{"en":{"":"&lt;a target=\"_blank\" title=\"d:Special:EntityPage\/P2699\" href=\"https:\/\/www.wikidata.org\/wiki\/Special:EntityPage\/P2699\"&gt;URL&lt;\/a&gt;"}},"text\/plain":{"en":{"":"URL"}}},"{\"value\":\"https:\\\/\\\/www.geograph.org.uk\\\/profile\\\/9025\",\"type\":\"string\"}":{"text\/html":{"en":{"P2699":"&lt;a target=\"_blank\" rel=\"nofollow\" class=\"external free\" href=\"https:\/\/www.geograph.org.uk\/profile\/9025\"&gt;https:\/\/www.geograph.org.uk\/profile\/9025&lt;\/a&gt;"}},"text\/plain":{"en":{"P2699":"https:\/\/www.geograph.org.uk\/profile\/9025"}}},"{\"value\":{\"entity-type\":\"property\",\"numeric-id\":2093,\"id\":\"P2093\"},\"type\":\"wikibase-entityid\"}":{"text\/html":{"en":{"":"&lt;a target=\"_blank\" title=\"d:Special:EntityPage\/P2093\" href=\"https:\/\/www.wikidata.org\/wiki\/Special:EntityPage\/P2093\"&gt;author name string&lt;\/a&gt;"}},"text\/plain":{"en":{"":"author name string"}}},"{\"value\":\"Oxymoron\",\"type\":\"string\"}":{"text\/html":{"en":{"P2093":"Oxymoron"}},"text\/plain":{"en":{"P2093":"Oxymoron"}}}}' class='wbmi-entityview-statementsGroup wbmi-entityview-statementsGroup-P170 oo-ui-layout oo-ui-panelLayout oo-ui-panelLayout-framed'><div class='wbmi-statements-widget'><div class='wbmi-statement-header'><div class='wbmi-entity-data'><div class='wbmi-entity-title'><h4 class='wbmi-entity-label'><bdi><a target="_blank" title="d:Special:EntityPage/P170" href="https://www.wikidata.org/wiki/Special:EntityPage/P170">creator</a></bdi></h4></div></div></div><div class='wbmi-content-items-group'><div class='wbmi-item wbmi-item-read'><div class='wbmi-item-container'><div class='wbmi-entity-header'><div class='wbmi-entity-data'><div class='wbmi-entity-title'><h4 class='wbmi-entity-label'><bdi>some value</bdi></h4></div></div></div><div class='wbmi-item-qualifiers'><div class='wbmi-snaklist-container'><div class='wbmi-snaklist-content'><div class='wbmi-snak'><div class='wbmi-snak-value'><a target="_blank" title="d:Special:EntityPage/P3831" href="https://www.wikidata.org/wiki/Special:EntityPage/P3831">object of statement has role</a><span class='wbmi-snak-value-separator'>: </span><span class='wbmi-snak-value--value'><a target="_blank" title="d:Special:EntityPage/Q33231" href="https://www.wikidata.org/wiki/Special:EntityPage/Q33231">photographer</a></span></div></div><div class='wbmi-snak'><div class='wbmi-snak-value'><a target="_blank" title="d:Special:EntityPage/P2699" href="https://www.wikidata.org/wiki/Special:EntityPage/P2699">URL</a><span class='wbmi-snak-value-separator'>: </span><span class='wbmi-snak-value--value'><a target="_blank" rel="nofollow" class="external free" href="https://www.geograph.org.uk/profile/9025">https://www.geograph.org.uk/profile/9025</a></span></div></div><div class='wbmi-snak'><div class='wbmi-snak-value'><a target="_blank" title="d:Special:EntityPage/P2093" href="https://www.wikidata.org/wiki/Special:EntityPage/P2093">author name string</a><span class='wbmi-snak-value-separator'>: </span><span class='wbmi-snak-value--value'>Oxymoron</span></div></div></div></div></div></div></div></div></div></div><div id='P6216' data-mw-property='P6216' data-mw-statements='[{"mainsnak":{"snaktype":"value","property":"P6216","hash":"5570347fdc76d2a80732f51ea10ee4b144a084e0","datavalue":{"value":{"entity-type":"item","numeric-id":50423863,"id":"Q50423863"},"type":"wikibase-entityid"}},"type":"statement","id":"M13603419$08E01592-FD76-4D0C-99A5-754C99CE334E","rank":"normal"}]' data-mw-formatvalue='{"{\"value\":{\"entity-type\":\"property\",\"numeric-id\":6216,\"id\":\"P6216\"},\"type\":\"wikibase-entityid\"}":{"text\/html":{"en":{"":"&lt;a target=\"_blank\" title=\"d:Special:EntityPage\/P6216\" href=\"https:\/\/www.wikidata.org\/wiki\/Special:EntityPage\/P6216\"&gt;copyright status&lt;\/a&gt;"}},"text\/plain":{"en":{"":"copyright status"}}},"{\"value\":{\"entity-type\":\"item\",\"numeric-id\":50423863,\"id\":\"Q50423863\"},\"type\":\"wikibase-entityid\"}":{"text\/html":{"en":{"P6216":"&lt;a target=\"_blank\" title=\"d:Special:EntityPage\/Q50423863\" href=\"https:\/\/www.wikidata.org\/wiki\/Special:EntityPage\/Q50423863\"&gt;copyrighted&lt;\/a&gt;"}},"text\/plain":{"en":{"P6216":"copyrighted"}}}}' class='wbmi-entityview-statementsGroup wbmi-entityview-statementsGroup-P6216 oo-ui-layout oo-ui-panelLayout oo-ui-panelLayout-framed'><div class='wbmi-statements-widget'><div class='wbmi-statement-header'><div class='wbmi-entity-data'><div class='wbmi-entity-title'><h4 class='wbmi-entity-label'><bdi><a target="_blank" title="d:Special:EntityPage/P6216" href="https://www.wikidata.org/wiki/Special:EntityPage/P6216">copyright status</a></bdi></h4></div></div></div><div class='wbmi-content-items-group'><div class='wbmi-item wbmi-item-read'><div class='wbmi-item-container'><div class='wbmi-entity-header'><div class='wbmi-entity-data'><div class='wbmi-entity-title'><h4 class='wbmi-entity-label'><bdi><a target="_blank" title="d:Special:EntityPage/Q50423863" href="https://www.wikidata.org/wiki/Special:EntityPage/Q50423863">copyrighted</a></bdi></h4></div></div></div></div></div></div></div></div><div id='P275' data-mw-property='P275' data-mw-statements='[{"mainsnak":{"snaktype":"value","property":"P275","hash":"a62aa88e8696cafc169e9591e6d34b5d3ec5b93e","datavalue":{"value":{"entity-type":"item","numeric-id":19068220,"id":"Q19068220"},"type":"wikibase-entityid"}},"type":"statement","qualifiers":{"P1476":[{"snaktype":"value","property":"P1476","hash":"bb00031c4666c9c22cdf046a1cbceec08d800f60","datavalue":{"value":{"text":"Entrance to Wollaton Hall Stable Block","language":"en"},"type":"monolingualtext"}}],"P2093":[{"snaktype":"value","property":"P2093","hash":"3dfcf567bb045aedb6623e8ea894e46cd66d9c10","datavalue":{"value":"Oxymoron","type":"string"}}]},"qualifiers-order":["P1476","P2093"],"id":"M13603419$2782A5A6-F09A-425A-8CD8-3A477816C01D","rank":"normal"}]' data-mw-formatvalue='{"{\"value\":{\"entity-type\":\"property\",\"numeric-id\":275,\"id\":\"P275\"},\"type\":\"wikibase-entityid\"}":{"text\/html":{"en":{"":"&lt;a target=\"_blank\" title=\"d:Special:EntityPage\/P275\" href=\"https:\/\/www.wikidata.org\/wiki\/Special:EntityPage\/P275\"&gt;copyright license&lt;\/a&gt;"}},"text\/plain":{"en":{"":"copyright license"}}},"{\"value\":{\"entity-type\":\"item\",\"numeric-id\":19068220,\"id\":\"Q19068220\"},\"type\":\"wikibase-entityid\"}":{"text\/html":{"en":{"P275":"&lt;a target=\"_blank\" title=\"d:Special:EntityPage\/Q19068220\" href=\"https:\/\/www.wikidata.org\/wiki\/Special:EntityPage\/Q19068220\"&gt;Creative Commons Attribution-ShareAlike 2.0 Generic&lt;\/a&gt;"}},"text\/plain":{"en":{"P275":"Creative Commons Attribution-ShareAlike 2.0 Generic"}}},"{\"value\":{\"entity-type\":\"property\",\"numeric-id\":1476,\"id\":\"P1476\"},\"type\":\"wikibase-entityid\"}":{"text\/html":{"en":{"":"&lt;a target=\"_blank\" title=\"d:Special:EntityPage\/P1476\" href=\"https:\/\/www.wikidata.org\/wiki\/Special:EntityPage\/P1476\"&gt;title&lt;\/a&gt;"}},"text\/plain":{"en":{"":"title"}}},"{\"value\":{\"text\":\"Entrance to Wollaton Hall Stable Block\",\"language\":\"en\"},\"type\":\"monolingualtext\"}":{"text\/html":{"en":{"P1476":"&lt;span lang=\"en\" class=\"wb-monolingualtext-value\"&gt;Entrance to Wollaton Hall Stable Block&lt;\/span&gt; &lt;span class=\"wb-monolingualtext-language-name\" dir=\"auto\"&gt;(English)&lt;\/span&gt;"}},"text\/plain":{"en":{"P1476":"Entrance to Wollaton Hall Stable Block"}}},"{\"value\":{\"entity-type\":\"property\",\"numeric-id\":2093,\"id\":\"P2093\"},\"type\":\"wikibase-entityid\"}":{"text\/html":{"en":{"":"&lt;a target=\"_blank\" title=\"d:Special:EntityPage\/P2093\" href=\"https:\/\/www.wikidata.org\/wiki\/Special:EntityPage\/P2093\"&gt;author name string&lt;\/a&gt;"}},"text\/plain":{"en":{"":"author name string"}}},"{\"value\":\"Oxymoron\",\"type\":\"string\"}":{"text\/html":{"en":{"P2093":"Oxymoron"}},"text\/plain":{"en":{"P2093":"Oxymoron"}}}}' class='wbmi-entityview-statementsGroup wbmi-entityview-statementsGroup-P275 oo-ui-layout oo-ui-panelLayout oo-ui-panelLayout-framed'><div class='wbmi-statements-widget'><div class='wbmi-statement-header'><div class='wbmi-entity-data'><div class='wbmi-entity-title'><h4 class='wbmi-entity-label'><bdi><a target="_blank" title="d:Special:EntityPage/P275" href="https://www.wikidata.org/wiki/Special:EntityPage/P275">copyright license</a></bdi></h4></div></div></div><div class='wbmi-content-items-group'><div class='wbmi-item wbmi-item-read'><div class='wbmi-item-container'><div class='wbmi-entity-header'><div class='wbmi-entity-data'><div class='wbmi-entity-title'><h4 class='wbmi-entity-label'><bdi><a target="_blank" title="d:Special:EntityPage/Q19068220" href="https://www.wikidata.org/wiki/Special:EntityPage/Q19068220">Creative Commons Attribution-ShareAlike 2.0 Generic</a></bdi></h4></div></div></div><div class='wbmi-item-qualifiers'><div class='wbmi-snaklist-container'><div class='wbmi-snaklist-content'><div class='wbmi-snak'><div class='wbmi-snak-value'><a target="_blank" title="d:Special:EntityPage/P1476" href="https://www.wikidata.org/wiki/Special:EntityPage/P1476">title</a><span class='wbmi-snak-value-separator'>: </span><span class='wbmi-snak-value--value'><span lang="en" class="wb-monolingualtext-value">Entrance to Wollaton Hall Stable Block</span> <span class="wb-monolingualtext-language-name" dir="auto">(English)</span></span></div></div><div class='wbmi-snak'><div class='wbmi-snak-value'><a target="_blank" title="d:Special:EntityPage/P2093" href="https://www.wikidata.org/wiki/Special:EntityPage/P2093">author name string</a><span class='wbmi-snak-value-separator'>: </span><span class='wbmi-snak-value--value'>Oxymoron</span></div></div></div></div></div></div></div></div></div></div><div id='P571' data-mw-property='P571' data-mw-statements='[{"mainsnak":{"snaktype":"value","property":"P571","hash":"698e29f20236154c504bfdab564751655201b971","datavalue":{"value":{"time":"+2008-08-12T00:00:00Z","timezone":0,"before":0,"after":0,"precision":11,"calendarmodel":"http:\/\/www.wikidata.org\/entity\/Q1985727"},"type":"time"}},"type":"statement","id":"M13603419$3A99910D-19D6-4F4E-BCC8-5568E4DFB76D","rank":"normal"}]' data-mw-formatvalue='{"{\"value\":{\"entity-type\":\"property\",\"numeric-id\":571,\"id\":\"P571\"},\"type\":\"wikibase-entityid\"}":{"text\/html":{"en":{"":"&lt;a target=\"_blank\" title=\"d:Special:EntityPage\/P571\" href=\"https:\/\/www.wikidata.org\/wiki\/Special:EntityPage\/P571\"&gt;inception&lt;\/a&gt;"}},"text\/plain":{"en":{"":"inception"}}},"{\"value\":{\"time\":\"+2008-08-12T00:00:00Z\",\"timezone\":0,\"before\":0,\"after\":0,\"precision\":11,\"calendarmodel\":\"http:\\\/\\\/www.wikidata.org\\\/entity\\\/Q1985727\"},\"type\":\"time\"}":{"text\/html":{"en":{"P571":"12 August 2008"}},"text\/plain":{"en":{"P571":"12 August 2008"}}}}' class='wbmi-entityview-statementsGroup wbmi-entityview-statementsGroup-P571 oo-ui-layout oo-ui-panelLayout oo-ui-panelLayout-framed'><div class='wbmi-statements-widget'><div class='wbmi-statement-header'><div class='wbmi-entity-data'><div class='wbmi-entity-title'><h4 class='wbmi-entity-label'><bdi><a target="_blank" title="d:Special:EntityPage/P571" href="https://www.wikidata.org/wiki/Special:EntityPage/P571">inception</a></bdi></h4></div></div></div><div class='wbmi-content-items-group'><div class='wbmi-item wbmi-item-read'><div class='wbmi-item-container'><div class='wbmi-entity-header'><div class='wbmi-entity-data'><div class='wbmi-entity-title'><h4 class='wbmi-entity-label'><bdi>12 August 2008</bdi></h4></div></div></div></div></div></div></div></div><div id='P7482' data-mw-property='P7482' data-mw-statements='[{"mainsnak":{"snaktype":"value","property":"P7482","hash":"b82dd47222a210c6dc1f428b693c2fbf7b0e0d6e","datavalue":{"value":{"entity-type":"item","numeric-id":74228490,"id":"Q74228490"},"type":"wikibase-entityid"}},"type":"statement","qualifiers":{"P973":[{"snaktype":"value","property":"P973","hash":"3ea67acec6f1710eb240e9ff2bd31c7063ac0ec9","datavalue":{"value":"https:\/\/www.geograph.org.uk\/photo\/919090","type":"string"}}],"P7384":[{"snaktype":"value","property":"P7384","hash":"bb990f2f6a45cc73423bcecaf350e6b5c7573892","datavalue":{"value":"919090","type":"string"}}],"P137":[{"snaktype":"value","property":"P137","hash":"6c10984f940287831abe4f9cc1108340b92dd359","datavalue":{"value":{"entity-type":"item","numeric-id":1503119,"id":"Q1503119"},"type":"wikibase-entityid"}}]},"qualifiers-order":["P973","P7384","P137"],"id":"M13603419$F2F0BDED-3A7A-44FA-91A7-B38B54C48869","rank":"normal"}]' data-mw-formatvalue='{"{\"value\":{\"entity-type\":\"property\",\"numeric-id\":7482,\"id\":\"P7482\"},\"type\":\"wikibase-entityid\"}":{"text\/html":{"en":{"":"&lt;a target=\"_blank\" title=\"d:Special:EntityPage\/P7482\" href=\"https:\/\/www.wikidata.org\/wiki\/Special:EntityPage\/P7482\"&gt;source of file&lt;\/a&gt;"}},"text\/plain":{"en":{"":"source of file"}}},"{\"value\":{\"entity-type\":\"item\",\"numeric-id\":74228490,\"id\":\"Q74228490\"},\"type\":\"wikibase-entityid\"}":{"text\/html":{"en":{"P7482":"&lt;a target=\"_blank\" title=\"d:Special:EntityPage\/Q74228490\" href=\"https:\/\/www.wikidata.org\/wiki\/Special:EntityPage\/Q74228490\"&gt;file available on the internet&lt;\/a&gt;"}},"text\/plain":{"en":{"P7482":"file available on the internet"}}},"{\"value\":{\"entity-type\":\"property\",\"numeric-id\":973,\"id\":\"P973\"},\"type\":\"wikibase-entityid\"}":{"text\/html":{"en":{"":"&lt;a target=\"_blank\" title=\"d:Special:EntityPage\/P973\" href=\"https:\/\/www.wikidata.org\/wiki\/Special:EntityPage\/P973\"&gt;described at URL&lt;\/a&gt;"}},"text\/plain":{"en":{"":"described at URL"}}},"{\"value\":\"https:\\\/\\\/www.geograph.org.uk\\\/photo\\\/919090\",\"type\":\"string\"}":{"text\/html":{"en":{"P973":"&lt;a target=\"_blank\" rel=\"nofollow\" class=\"external free\" href=\"https:\/\/www.geograph.org.uk\/photo\/919090\"&gt;https:\/\/www.geograph.org.uk\/photo\/919090&lt;\/a&gt;"}},"text\/plain":{"en":{"P973":"https:\/\/www.geograph.org.uk\/photo\/919090"}}},"{\"value\":{\"entity-type\":\"property\",\"numeric-id\":7384,\"id\":\"P7384\"},\"type\":\"wikibase-entityid\"}":{"text\/html":{"en":{"":"&lt;a target=\"_blank\" title=\"d:Special:EntityPage\/P7384\" href=\"https:\/\/www.wikidata.org\/wiki\/Special:EntityPage\/P7384\"&gt;geograph.org.uk image ID&lt;\/a&gt;"}},"text\/plain":{"en":{"":"geograph.org.uk image ID"}}},"{\"value\":\"919090\",\"type\":\"string\"}":{"text\/html":{"en":{"P7384":"&lt;a target=\"_blank\" class=\"wb-external-id external\" href=\"https:\/\/www.geograph.org.uk\/photo\/919090\" rel=\"nofollow\"&gt;919090&lt;\/a&gt;"}},"text\/plain":{"en":{"P7384":"919090"}}},"{\"value\":{\"entity-type\":\"property\",\"numeric-id\":137,\"id\":\"P137\"},\"type\":\"wikibase-entityid\"}":{"text\/html":{"en":{"":"&lt;a target=\"_blank\" title=\"d:Special:EntityPage\/P137\" href=\"https:\/\/www.wikidata.org\/wiki\/Special:EntityPage\/P137\"&gt;operator&lt;\/a&gt;"}},"text\/plain":{"en":{"":"operator"}}},"{\"value\":{\"entity-type\":\"item\",\"numeric-id\":1503119,\"id\":\"Q1503119\"},\"type\":\"wikibase-entityid\"}":{"text\/html":{"en":{"P137":"&lt;a target=\"_blank\" title=\"d:Special:EntityPage\/Q1503119\" href=\"https:\/\/www.wikidata.org\/wiki\/Special:EntityPage\/Q1503119\"&gt;Geograph Britain and Ireland&lt;\/a&gt;"}},"text\/plain":{"en":{"P137":"Geograph Britain and Ireland"}}}}' class='wbmi-entityview-statementsGroup wbmi-entityview-statementsGroup-P7482 oo-ui-layout oo-ui-panelLayout oo-ui-panelLayout-framed'><div class='wbmi-statements-widget'><div class='wbmi-statement-header'><div class='wbmi-entity-data'><div class='wbmi-entity-title'><h4 class='wbmi-entity-label'><bdi><a target="_blank" title="d:Special:EntityPage/P7482" href="https://www.wikidata.org/wiki/Special:EntityPage/P7482">source of file</a></bdi></h4></div></div></div><div class='wbmi-content-items-group'><div class='wbmi-item wbmi-item-read'><div class='wbmi-item-container'><div class='wbmi-entity-header'><div class='wbmi-entity-data'><div class='wbmi-entity-title'><h4 class='wbmi-entity-label'><bdi><a target="_blank" title="d:Special:EntityPage/Q74228490" href="https://www.wikidata.org/wiki/Special:EntityPage/Q74228490">file available on the internet</a></bdi></h4></div></div></div><div class='wbmi-item-qualifiers'><div class='wbmi-snaklist-container'><div class='wbmi-snaklist-content'><div class='wbmi-snak'><div class='wbmi-snak-value'><a target="_blank" title="d:Special:EntityPage/P973" href="https://www.wikidata.org/wiki/Special:EntityPage/P973">described at URL</a><span class='wbmi-snak-value-separator'>: </span><span class='wbmi-snak-value--value'><a target="_blank" rel="nofollow" class="external free" href="https://www.geograph.org.uk/photo/919090">https://www.geograph.org.uk/photo/919090</a></span></div></div><div class='wbmi-snak'><div class='wbmi-snak-value'><a target="_blank" title="d:Special:EntityPage/P7384" href="https://www.wikidata.org/wiki/Special:EntityPage/P7384">geograph.org.uk image ID</a><span class='wbmi-snak-value-separator'>: </span><span class='wbmi-snak-value--value'><a target="_blank" class="wb-external-id external" href="https://www.geograph.org.uk/photo/919090" rel="nofollow">919090</a></span></div></div><div class='wbmi-snak'><div class='wbmi-snak-value'><a target="_blank" title="d:Special:EntityPage/P137" href="https://www.wikidata.org/wiki/Special:EntityPage/P137">operator</a><span class='wbmi-snak-value-separator'>: </span><span class='wbmi-snak-value--value'><a target="_blank" title="d:Special:EntityPage/Q1503119" href="https://www.wikidata.org/wiki/Special:EntityPage/Q1503119">Geograph Britain and Ireland</a></span></div></div></div></div></div></div></div></div></div></div><div id='P1259' data-mw-property='P1259' data-mw-statements='[{"mainsnak":{"snaktype":"value","property":"P1259","hash":"8349a2621078bc4f51097e892ee578323ec76110","datavalue":{"value":{"latitude":52.94707,"longitude":-1.2104,"altitude":null,"precision":1.0e-5,"globe":"http:\/\/www.wikidata.org\/entity\/Q2"},"type":"globecoordinate"}},"type":"statement","qualifiers":{"P7787":[{"snaktype":"value","property":"P7787","hash":"d1ac7394a145478bcb7cd9db960697034982f34f","datavalue":{"value":{"amount":"+315","unit":"http:\/\/www.wikidata.org\/entity\/Q28390"},"type":"quantity"}}]},"qualifiers-order":["P7787"],"id":"M13603419$8B8C7A58-8605-4CB4-9E16-D96823E83BFC","rank":"normal"}]' data-mw-formatvalue='{"{\"value\":{\"entity-type\":\"property\",\"numeric-id\":1259,\"id\":\"P1259\"},\"type\":\"wikibase-entityid\"}":{"text\/html":{"en":{"":"&lt;a target=\"_blank\" title=\"d:Special:EntityPage\/P1259\" href=\"https:\/\/www.wikidata.org\/wiki\/Special:EntityPage\/P1259\"&gt;coordinates of the point of view&lt;\/a&gt;"}},"text\/plain":{"en":{"":"coordinates of the point of view"}}},"{\"value\":{\"latitude\":52.94707,\"longitude\":-1.2104,\"altitude\":null,\"precision\":1.0e-5,\"globe\":\"http:\\\/\\\/www.wikidata.org\\\/entity\\\/Q2\"},\"type\":\"globecoordinate\"}":{"text\/html":{"en":{"P1259":"52\u00b056&amp;apos;49.45&amp;quot;N, 1\u00b012&amp;apos;37.44&amp;quot;W"}},"text\/plain":{"en":{"P1259":"52\u00b056&#039;49.45\"N, 1\u00b012&#039;37.44\"W"}}},"{\"value\":{\"entity-type\":\"property\",\"numeric-id\":7787,\"id\":\"P7787\"},\"type\":\"wikibase-entityid\"}":{"text\/html":{"en":{"":"&lt;a target=\"_blank\" title=\"d:Special:EntityPage\/P7787\" href=\"https:\/\/www.wikidata.org\/wiki\/Special:EntityPage\/P7787\"&gt;heading&lt;\/a&gt;"}},"text\/plain":{"en":{"":"heading"}}},"{\"value\":{\"amount\":\"+315\",\"unit\":\"http:\\\/\\\/www.wikidata.org\\\/entity\\\/Q28390\"},\"type\":\"quantity\"}":{"text\/html":{"en":{"P7787":"315 &lt;span class=\"wb-unit\"&gt;degree&lt;\/span&gt;"}},"text\/plain":{"en":{"P7787":"315 degree"}}}}' class='wbmi-entityview-statementsGroup wbmi-entityview-statementsGroup-P1259 oo-ui-layout oo-ui-panelLayout oo-ui-panelLayout-framed'><div class='wbmi-statements-widget'><div class='wbmi-statement-header'><div class='wbmi-entity-data'><div class='wbmi-entity-title'><h4 class='wbmi-entity-label'><bdi><a target="_blank" title="d:Special:EntityPage/P1259" href="https://www.wikidata.org/wiki/Special:EntityPage/P1259">coordinates of the point of view</a></bdi></h4></div></div></div><div class='wbmi-content-items-group'><div class='wbmi-item wbmi-item-read'><div class='wbmi-item-container'><div class='wbmi-entity-header'><div class='wbmi-entity-data'><div class='wbmi-entity-title'><h4 class='wbmi-entity-label'><bdi>52°56&apos;49.45&quot;N, 1°12&apos;37.44&quot;W</bdi></h4></div></div></div><div class='wbmi-item-qualifiers'><div class='wbmi-snaklist-container'><div class='wbmi-snaklist-content'><div class='wbmi-snak'><div class='wbmi-snak-value'><a target="_blank" title="d:Special:EntityPage/P7787" href="https://www.wikidata.org/wiki/Special:EntityPage/P7787">heading</a><span class='wbmi-snak-value-separator'>: </span><span class='wbmi-snak-value--value'>315 <span class="wb-unit">degree</span></span></div></div></div></div></div></div></div></div></div></div><div id='P9149' data-mw-property='P9149' data-mw-statements='[{"mainsnak":{"snaktype":"value","property":"P9149","hash":"956e3fb0d9f8d91f1be38aad12786d8d2349b4f9","datavalue":{"value":{"latitude":52.94761,"longitude":-1.211,"altitude":null,"precision":1.0e-5,"globe":"http:\/\/www.wikidata.org\/entity\/Q2"},"type":"globecoordinate"}},"type":"statement","qualifiers":{"P7787":[{"snaktype":"value","property":"P7787","hash":"d1ac7394a145478bcb7cd9db960697034982f34f","datavalue":{"value":{"amount":"+315","unit":"http:\/\/www.wikidata.org\/entity\/Q28390"},"type":"quantity"}}]},"qualifiers-order":["P7787"],"id":"M13603419$C3651EBD-4A10-422F-B7CE-581E655DFDD3","rank":"normal"}]' data-mw-formatvalue='{"{\"value\":{\"entity-type\":\"property\",\"numeric-id\":9149,\"id\":\"P9149\"},\"type\":\"wikibase-entityid\"}":{"text\/html":{"en":{"":"&lt;a target=\"_blank\" title=\"d:Special:EntityPage\/P9149\" href=\"https:\/\/www.wikidata.org\/wiki\/Special:EntityPage\/P9149\"&gt;coordinates of depicted place&lt;\/a&gt;"}},"text\/plain":{"en":{"":"coordinates of depicted place"}}},"{\"value\":{\"latitude\":52.94761,\"longitude\":-1.211,\"altitude\":null,\"precision\":1.0e-5,\"globe\":\"http:\\\/\\\/www.wikidata.org\\\/entity\\\/Q2\"},\"type\":\"globecoordinate\"}":{"text\/html":{"en":{"P9149":"52\u00b056&amp;apos;51.40&amp;quot;N, 1\u00b012&amp;apos;39.60&amp;quot;W"}},"text\/plain":{"en":{"P9149":"52\u00b056&#039;51.40\"N, 1\u00b012&#039;39.60\"W"}}},"{\"value\":{\"entity-type\":\"property\",\"numeric-id\":7787,\"id\":\"P7787\"},\"type\":\"wikibase-entityid\"}":{"text\/html":{"en":{"":"&lt;a target=\"_blank\" title=\"d:Special:EntityPage\/P7787\" href=\"https:\/\/www.wikidata.org\/wiki\/Special:EntityPage\/P7787\"&gt;heading&lt;\/a&gt;"}},"text\/plain":{"en":{"":"heading"}}},"{\"value\":{\"amount\":\"+315\",\"unit\":\"http:\\\/\\\/www.wikidata.org\\\/entity\\\/Q28390\"},\"type\":\"quantity\"}":{"text\/html":{"en":{"P7787":"315 &lt;span class=\"wb-unit\"&gt;degree&lt;\/span&gt;"}},"text\/plain":{"en":{"P7787":"315 degree"}}}}' class='wbmi-entityview-statementsGroup wbmi-entityview-statementsGroup-P9149 oo-ui-layout oo-ui-panelLayout oo-ui-panelLayout-framed'><div class='wbmi-statements-widget'><div class='wbmi-statement-header'><div class='wbmi-entity-data'><div class='wbmi-entity-title'><h4 class='wbmi-entity-label'><bdi><a target="_blank" title="d:Special:EntityPage/P9149" href="https://www.wikidata.org/wiki/Special:EntityPage/P9149">coordinates of depicted place</a></bdi></h4></div></div></div><div class='wbmi-content-items-group'><div class='wbmi-item wbmi-item-read'><div class='wbmi-item-container'><div class='wbmi-entity-header'><div class='wbmi-entity-data'><div class='wbmi-entity-title'><h4 class='wbmi-entity-label'><bdi>52°56&apos;51.40&quot;N, 1°12&apos;39.60&quot;W</bdi></h4></div></div></div><div class='wbmi-item-qualifiers'><div class='wbmi-snaklist-container'><div class='wbmi-snaklist-content'><div class='wbmi-snak'><div class='wbmi-snak-value'><a target="_blank" title="d:Special:EntityPage/P7787" href="https://www.wikidata.org/wiki/Special:EntityPage/P7787">heading</a><span class='wbmi-snak-value-separator'>: </span><span class='wbmi-snak-value--value'>315 <span class="wb-unit">degree</span></span></div></div></div></div></div></div></div></div></div></div><div id='P1163' data-mw-property='P1163' data-mw-statements='[{"mainsnak":{"snaktype":"value","property":"P1163","hash":"723d30b878d4a8deb968b0db429888e5353661a2","datavalue":{"value":"image\/jpeg","type":"string"}},"type":"statement","id":"M13603419$6CB5C549-F63C-48FA-A41A-7D409D3633FA","rank":"normal"}]' data-mw-formatvalue='{"{\"value\":{\"entity-type\":\"property\",\"numeric-id\":1163,\"id\":\"P1163\"},\"type\":\"wikibase-entityid\"}":{"text\/html":{"en":{"":"&lt;a target=\"_blank\" title=\"d:Special:EntityPage\/P1163\" href=\"https:\/\/www.wikidata.org\/wiki\/Special:EntityPage\/P1163\"&gt;media type&lt;\/a&gt;"}},"text\/plain":{"en":{"":"media type"}}},"{\"value\":\"image\\\/jpeg\",\"type\":\"string\"}":{"text\/html":{"en":{"P1163":"image\/jpeg"}},"text\/plain":{"en":{"P1163":"image\/jpeg"}}}}' class='wbmi-entityview-statementsGroup wbmi-entityview-statementsGroup-P1163 oo-ui-layout oo-ui-panelLayout oo-ui-panelLayout-framed'><div class='wbmi-statements-widget'><div class='wbmi-statement-header'><div class='wbmi-entity-data'><div class='wbmi-entity-title'><h4 class='wbmi-entity-label'><bdi><a target="_blank" title="d:Special:EntityPage/P1163" href="https://www.wikidata.org/wiki/Special:EntityPage/P1163">media type</a></bdi></h4></div></div></div><div class='wbmi-content-items-group'><div class='wbmi-item wbmi-item-read'><div class='wbmi-item-container'><div class='wbmi-entity-header'><div class='wbmi-entity-data'><div class='wbmi-entity-title'><h4 class='wbmi-entity-label'><bdi>image/jpeg</bdi></h4></div></div></div></div></div></div></div></div><div id='P7384' data-mw-property='P7384' data-mw-statements='[{"mainsnak":{"snaktype":"value","property":"P7384","hash":"bb990f2f6a45cc73423bcecaf350e6b5c7573892","datavalue":{"value":"919090","type":"string"}},"type":"statement","id":"M13603419$228C7F24-4F0C-4930-9DB5-1A18A9826F01","rank":"normal"}]' data-mw-formatvalue='{"{\"value\":{\"entity-type\":\"property\",\"numeric-id\":7384,\"id\":\"P7384\"},\"type\":\"wikibase-entityid\"}":{"text\/html":{"en":{"":"&lt;a target=\"_blank\" title=\"d:Special:EntityPage\/P7384\" href=\"https:\/\/www.wikidata.org\/wiki\/Special:EntityPage\/P7384\"&gt;geograph.org.uk image ID&lt;\/a&gt;"}},"text\/plain":{"en":{"":"geograph.org.uk image ID"}}},"{\"value\":\"919090\",\"type\":\"string\"}":{"text\/html":{"en":{"P7384":"&lt;a target=\"_blank\" class=\"wb-external-id external\" href=\"https:\/\/www.geograph.org.uk\/photo\/919090\" rel=\"nofollow\"&gt;919090&lt;\/a&gt;"}},"text\/plain":{"en":{"P7384":"919090"}}}}' class='wbmi-entityview-statementsGroup wbmi-entityview-statementsGroup-P7384 oo-ui-layout oo-ui-panelLayout oo-ui-panelLayout-framed'><div class='wbmi-statements-widget'><div class='wbmi-statement-header'><div class='wbmi-entity-data'><div class='wbmi-entity-title'><h4 class='wbmi-entity-label'><bdi><a target="_blank" title="d:Special:EntityPage/P7384" href="https://www.wikidata.org/wiki/Special:EntityPage/P7384">geograph.org.uk image ID</a></bdi></h4></div></div></div><div class='wbmi-content-items-group'><div class='wbmi-item wbmi-item-read'><div class='wbmi-item-container'><div class='wbmi-entity-header'><div class='wbmi-entity-data'><div class='wbmi-entity-title'><h4 class='wbmi-entity-label'><bdi><a target="_blank" class="wb-external-id external" href="https://www.geograph.org.uk/photo/919090" rel="nofollow">919090</a></bdi></h4></div></div></div></div></div></div></div></div><div id='P31' data-mw-property='P31' data-mw-statements='[{"mainsnak":{"snaktype":"value","property":"P31","hash":"78817782cf2abc9d185934ba3b526591e12840f2","datavalue":{"value":{"entity-type":"item","numeric-id":125191,"id":"Q125191"},"type":"wikibase-entityid"}},"type":"statement","id":"M13603419$B13BD70D-153F-4674-9DE6-F606300DC5B9","rank":"normal"}]' data-mw-formatvalue='{"{\"value\":{\"entity-type\":\"property\",\"numeric-id\":31,\"id\":\"P31\"},\"type\":\"wikibase-entityid\"}":{"text\/html":{"en":{"":"&lt;a target=\"_blank\" title=\"d:Special:EntityPage\/P31\" href=\"https:\/\/www.wikidata.org\/wiki\/Special:EntityPage\/P31\"&gt;instance of&lt;\/a&gt;"}},"text\/plain":{"en":{"":"instance of"}}},"{\"value\":{\"entity-type\":\"item\",\"numeric-id\":125191,\"id\":\"Q125191\"},\"type\":\"wikibase-entityid\"}":{"text\/html":{"en":{"P31":"&lt;a target=\"_blank\" title=\"d:Special:EntityPage\/Q125191\" href=\"https:\/\/www.wikidata.org\/wiki\/Special:EntityPage\/Q125191\"&gt;photograph&lt;\/a&gt;"}},"text\/plain":{"en":{"P31":"photograph"}}}}' class='wbmi-entityview-statementsGroup wbmi-entityview-statementsGroup-P31 oo-ui-layout oo-ui-panelLayout oo-ui-panelLayout-framed'><div class='wbmi-statements-widget'><div class='wbmi-statement-header'><div class='wbmi-entity-data'><div class='wbmi-entity-title'><h4 class='wbmi-entity-label'><bdi><a target="_blank" title="d:Special:EntityPage/P31" href="https://www.wikidata.org/wiki/Special:EntityPage/P31">instance of</a></bdi></h4></div></div></div><div class='wbmi-content-items-group'><div class='wbmi-item wbmi-item-read'><div class='wbmi-item-container'><div class='wbmi-entity-header'><div class='wbmi-entity-data'><div class='wbmi-entity-title'><h4 class='wbmi-entity-label'><bdi><a target="_blank" title="d:Special:EntityPage/Q125191" href="https://www.wikidata.org/wiki/Special:EntityPage/Q125191">photograph</a></bdi></h4></div></div></div></div></div></div></div></div><div id='P1071' data-mw-property='P1071' data-mw-statements='[{"mainsnak":{"snaktype":"value","property":"P1071","hash":"bd9a1ee860e9e6922460a8937a068123b223649e","datavalue":{"value":{"entity-type":"item","numeric-id":21885994,"id":"Q21885994"},"type":"wikibase-entityid"}},"type":"statement","id":"M13603419$F1F3BC6B-B10A-4758-B7CD-881B15D6ED0F","rank":"normal"}]' data-mw-formatvalue='{"{\"value\":{\"entity-type\":\"property\",\"numeric-id\":1071,\"id\":\"P1071\"},\"type\":\"wikibase-entityid\"}":{"text\/html":{"en":{"":"&lt;a target=\"_blank\" title=\"d:Special:EntityPage\/P1071\" href=\"https:\/\/www.wikidata.org\/wiki\/Special:EntityPage\/P1071\"&gt;location of creation&lt;\/a&gt;"}},"text\/plain":{"en":{"":"location of creation"}}},"{\"value\":{\"entity-type\":\"item\",\"numeric-id\":21885994,\"id\":\"Q21885994\"},\"type\":\"wikibase-entityid\"}":{"text\/html":{"en":{"P1071":"&lt;a target=\"_blank\" title=\"d:Special:EntityPage\/Q21885994\" href=\"https:\/\/www.wikidata.org\/wiki\/Special:EntityPage\/Q21885994\"&gt;City of Nottingham&lt;\/a&gt;"}},"text\/plain":{"en":{"P1071":"City of Nottingham"}}}}' class='wbmi-entityview-statementsGroup wbmi-entityview-statementsGroup-P1071 oo-ui-layout oo-ui-panelLayout oo-ui-panelLayout-framed'><div class='wbmi-statements-widget'><div class='wbmi-statement-header'><div class='wbmi-entity-data'><div class='wbmi-entity-title'><h4 class='wbmi-entity-label'><bdi><a target="_blank" title="d:Special:EntityPage/P1071" href="https://www.wikidata.org/wiki/Special:EntityPage/P1071">location of creation</a></bdi></h4></div></div></div><div class='wbmi-content-items-group'><div class='wbmi-item wbmi-item-read'><div class='wbmi-item-container'><div class='wbmi-entity-header'><div class='wbmi-entity-data'><div class='wbmi-entity-title'><h4 class='wbmi-entity-label'><bdi><a target="_blank" title="d:Special:EntityPage/Q21885994" href="https://www.wikidata.org/wiki/Special:EntityPage/Q21885994">City of Nottingham</a></bdi></h4></div></div></div></div></div></div></div></div></div></div></div></div></div>
<div class="printfooter" data-nosnippet="">Retrieved from "<a dir="ltr" href="https://commons.wikimedia.org/w/index.php?title=File:Entrance_to_Wollaton_Hall_Stable_Block_-_geograph.org.uk_-_919090.jpg&amp;oldid=957737933">https://commons.wikimedia.org/w/index.php?title=File:Entrance_to_Wollaton_Hall_Stable_Block_-_geograph.org.uk_-_919090.jpg&amp;oldid=957737933</a>"</div></div>
					<div id="catlinks" class="catlinks" data-mw="interface"><div id="mw-normal-catlinks" class="mw-normal-catlinks"><a href="/wiki/Special:Categories" title="Special:Categories">Categories</a>: <ul><li><a href="/wiki/Category:Wollaton_Hall_Stable_Block" title="Category:Wollaton Hall Stable Block">Wollaton Hall Stable Block</a></li><li><a href="/wiki/Category:Carriage_arches_in_the_United_Kingdom" title="Category:Carriage arches in the United Kingdom">Carriage arches in the United Kingdom</a></li></ul></div><div id="mw-hidden-catlinks" class="mw-hidden-catlinks mw-hidden-cats-user-shown">Hidden categories: <ul><li><a href="/wiki/Category:Information_field_template_with_formatting" title="Category:Information field template with formatting">Information field template with formatting</a></li><li><a href="/wiki/Category:CC-BY-SA-2.0" title="Category:CC-BY-SA-2.0">CC-BY-SA-2.0</a></li><li><a href="/wiki/Category:Images_from_Geograph_Britain_and_Ireland" title="Category:Images from Geograph Britain and Ireland">Images from Geograph Britain and Ireland</a></li><li><a href="/wiki/Category:United_Kingdom_photographs_taken_on_2008-08-12" title="Category:United Kingdom photographs taken on 2008-08-12">United Kingdom photographs taken on 2008-08-12</a></li><li><a href="/wiki/Category:Images_by_Oxyman_from_the_Geograph_British_Isles_project" title="Category:Images by Oxyman from the Geograph British Isles project">Images by Oxyman from the Geograph British Isles project</a></li></ul></div></div>
				</div>
			</main>
			
		</div>
		<div class="mw-footer-container">
			
<footer id="footer" class="mw-footer" >
	<ul id="footer-info">
	<li id="footer-info-lastmod"> This page was last edited on 16 November 2024, at 10:33.</li>
	<li id="footer-info-copyright">Files are available under licenses specified on their description page. All structured data from the file namespace is available under the <a rel="nofollow" class="external text" href="https://creativecommons.org/publicdomain/zero/1.0/">Creative Commons CC0 License</a>; all unstructured text is available under the <a rel="nofollow" class="external text" href="https://creativecommons.org/licenses/by-sa/4.0/">Creative Commons Attribution-ShareAlike License</a>;
additional terms may apply.
By using this site, you agree to the <a class="external text" href="https://foundation.wikimedia.org/wiki/Special:MyLanguage/Policy:Terms_of_Use">Terms of Use</a> and the <a class="external text" href="https://foundation.wikimedia.org/wiki/Special:MyLanguage/Policy:Privacy_policy">Privacy Policy</a>.</li>
</ul>

	<ul id="footer-places">
	<li id="footer-places-privacy"><a href="https://foundation.wikimedia.org/wiki/Special:MyLanguage/Policy:Privacy_policy">Privacy policy</a></li>
	<li id="footer-places-about"><a href="/wiki/Commons:Welcome">About Wikimedia Commons</a></li>
	<li id="footer-places-disclaimers"><a href="/wiki/Commons:General_disclaimer">Disclaimers</a></li>
	<li id="footer-places-wm-codeofconduct"><a href="https://foundation.wikimedia.org/wiki/Special:MyLanguage/Policy:Universal_Code_of_Conduct">Code of Conduct</a></li>
	<li id="footer-places-developers"><a href="https://developer.wikimedia.org">Developers</a></li>
	<li id="footer-places-statslink"><a href="https://stats.wikimedia.org/#/commons.wikimedia.org">Statistics</a></li>
	<li id="footer-places-cookiestatement"><a href="https://foundation.wikimedia.org/wiki/Special:MyLanguage/Policy:Cookie_statement">Cookie statement</a></li>
	<li id="footer-places-mobileview"><a href="//commons.wikimedia.org/w/index.php?title=File:Entrance_to_Wollaton_Hall_Stable_Block_-_geograph.org.uk_-_919090.jpg&amp;mobileaction=toggle_view_mobile" class="noprint stopMobileRedirectToggle">Mobile view</a></li>
</ul>

	<ul id="footer-icons" class="noprint">
	<li id="footer-copyrightico"><a href="https://www.wikimedia.org/" class="cdx-button cdx-button--fake-button cdx-button--size-large cdx-button--fake-button--enabled"><picture><source media="(min-width: 500px)" srcset="/static/images/footer/wikimedia-button.svg" width="84" height="29"><img src="/static/images/footer/wikimedia.svg" width="25" height="25" alt="Wikimedia Foundation" lang="en" loading="lazy"></picture></a></li>
	<li id="footer-poweredbyico"><a href="https://www.mediawiki.org/" class="cdx-button cdx-button--fake-button cdx-button--size-large cdx-button--fake-button--enabled"><picture><source media="(min-width: 500px)" srcset="/w/resources/assets/poweredby_mediawiki.svg" width="88" height="31"><img src="/w/resources/assets/mediawiki_compact.svg" alt="Powered by MediaWiki" lang="en" width="25" height="25" loading="lazy"></picture></a></li>
</ul>

</footer>

		</div>
	</div> 
</div> 
<div class="vector-header-container vector-sticky-header-container no-font-mode-scale">
	<div id="vector-sticky-header" class="vector-sticky-header">
		<div class="vector-sticky-header-start">
			<div class="vector-sticky-header-icon-start vector-button-flush-left vector-button-flush-right" aria-hidden="true">
				<button class="cdx-button cdx-button--weight-quiet cdx-button--icon-only vector-sticky-header-search-toggle" tabindex="-1" data-event-name="ui.vector-sticky-search-form.icon"><span class="vector-icon mw-ui-icon-search mw-ui-icon-wikimedia-search"></span>

<span>Search</span>
			</button>
		</div>
			
		<div role="search" class="vector-search-box-vue vector-search-box">
			<div class="vector-typeahead-search-container">
				<div class="cdx-typeahead-search">
					<form action="/w/index.php" id="vector-sticky-search-form" class="cdx-search-input cdx-search-input--has-end-button">
						<div  class="cdx-search-input__input-wrapper"  data-search-loc="header-moved">
							<div class="cdx-text-input cdx-text-input--has-start-icon">
								<input
									class="cdx-text-input__input mw-searchInput" autocomplete="off"
									
									type="search" name="search" placeholder="Search Wikimedia Commons">
								<span class="cdx-text-input__icon cdx-text-input__start-icon"></span>
							</div>
							<input type="hidden" name="title" value="Special:MediaSearch">
						</div>
						<button class="cdx-button cdx-search-input__end-button">Search</button>
					</form>
				</div>
			</div>
		</div>
		<div class="vector-sticky-header-context-bar">
				<nav aria-label="Contents" class="vector-toc-landmark">
						
					<div id="vector-sticky-header-toc" class="vector-dropdown mw-portlet mw-portlet-sticky-header-toc vector-sticky-header-toc vector-button-flush-left"  >
						<input type="checkbox" id="vector-sticky-header-toc-checkbox" role="button" aria-haspopup="true" data-event-name="ui.dropdown-vector-sticky-header-toc" class="vector-dropdown-checkbox "  aria-label="Toggle the table of contents"  >
						<label id="vector-sticky-header-toc-label" for="vector-sticky-header-toc-checkbox" class="vector-dropdown-label cdx-button cdx-button--fake-button cdx-button--fake-button--enabled cdx-button--weight-quiet cdx-button--icon-only " aria-hidden="true"  ><span class="vector-icon mw-ui-icon-listBullet mw-ui-icon-wikimedia-listBullet"></span>

<span class="vector-dropdown-label-text">Toggle the table of contents</span>
						</label>
						<div class="vector-dropdown-content">
					
						<div id="vector-sticky-header-toc-unpinned-container" class="vector-unpinned-container">
						</div>
					
						</div>
					</div>
			</nav>
				<div class="vector-sticky-header-context-bar-primary" aria-hidden="true" ><span class="mw-page-title-namespace">File</span><span class="mw-page-title-separator">:</span><span class="mw-page-title-main">Entrance to Wollaton Hall Stable Block - geograph.org.uk - 919090.jpg</span></div>
			</div>
		</div>
		<div class="vector-sticky-header-end" aria-hidden="true">
			<div class="vector-sticky-header-icons">
				<a href="#" class="cdx-button cdx-button--fake-button cdx-button--fake-button--enabled cdx-button--weight-quiet cdx-button--icon-only" id="ca-talk-sticky-header" tabindex="-1" data-event-name="talk-sticky-header"><span class="vector-icon mw-ui-icon-speechBubbles mw-ui-icon-wikimedia-speechBubbles"></span>

<span></span>
			</a>
			<a href="#" class="cdx-button cdx-button--fake-button cdx-button--fake-button--enabled cdx-button--weight-quiet cdx-button--icon-only" id="ca-subject-sticky-header" tabindex="-1" data-event-name="subject-sticky-header"><span class="vector-icon mw-ui-icon-article mw-ui-icon-wikimedia-article"></span>

<span></span>
			</a>
			<a href="#" class="cdx-button cdx-button--fake-button cdx-button--fake-button--enabled cdx-button--weight-quiet cdx-button--icon-only" id="ca-history-sticky-header" tabindex="-1" data-event-name="history-sticky-header"><span class="vector-icon mw-ui-icon-wikimedia-history mw-ui-icon-wikimedia-wikimedia-history"></span>

<span></span>
			</a>
			<a href="#" class="cdx-button cdx-button--fake-button cdx-button--fake-button--enabled cdx-button--weight-quiet cdx-button--icon-only mw-watchlink" id="ca-watchstar-sticky-header" tabindex="-1" data-event-name="watch-sticky-header"><span class="vector-icon mw-ui-icon-wikimedia-star mw-ui-icon-wikimedia-wikimedia-star"></span>

<span></span>
			</a>
			<a href="#" class="cdx-button cdx-button--fake-button cdx-button--fake-button--enabled cdx-button--weight-quiet cdx-button--icon-only" id="ca-edit-sticky-header" tabindex="-1" data-event-name="wikitext-edit-sticky-header"><span class="vector-icon mw-ui-icon-wikimedia-wikiText mw-ui-icon-wikimedia-wikimedia-wikiText"></span>

<span></span>
			</a>
			<a href="#" class="cdx-button cdx-button--fake-button cdx-button--fake-button--enabled cdx-button--weight-quiet cdx-button--icon-only" id="ca-ve-edit-sticky-header" tabindex="-1" data-event-name="ve-edit-sticky-header"><span class="vector-icon mw-ui-icon-wikimedia-edit mw-ui-icon-wikimedia-wikimedia-edit"></span>

<span></span>
			</a>
			<a href="#" class="cdx-button cdx-button--fake-button cdx-button--fake-button--enabled cdx-button--weight-quiet cdx-button--icon-only" id="ca-viewsource-sticky-header" tabindex="-1" data-event-name="ve-edit-protected-sticky-header"><span class="vector-icon mw-ui-icon-wikimedia-editLock mw-ui-icon-wikimedia-wikimedia-editLock"></span>

<span></span>
			</a>
		</div>
			<div class="vector-sticky-header-buttons">
				<a href="#" class="cdx-button cdx-button--fake-button cdx-button--fake-button--enabled cdx-button--weight-quiet cdx-button--action-progressive" id="ca-addsection-sticky-header" tabindex="-1" data-event-name="addsection-sticky-header"><span class="vector-icon mw-ui-icon-speechBubbleAdd-progressive mw-ui-icon-wikimedia-speechBubbleAdd-progressive"></span>

<span>Add topic</span>
			</a>
		</div>
			<div class="vector-sticky-header-icon-end">
				<div class="vector-user-links">
				</div>
			</div>
		</div>
	</div>
</div>
<div class="mw-portlet mw-portlet-dock-bottom emptyPortlet" id="p-dock-bottom">
	<ul>
		
	</ul>
</div>
<script>(RLQ=window.RLQ||[]).push(function(){mw.config.set({"wgHostname":"mw-web.eqiad.main-7bb5ff66d9-lgx74","wgBackendResponseTime":160,"wgPageParseReport":{"limitreport":{"cputime":"0.145","walltime":"0.184","ppvisitednodes":{"value":779,"limit":1000000},"revisionsize":{"value":916,"limit":2097152},"postexpandincludesize":{"value":21612,"limit":2097152},"templateargumentsize":{"value":2714,"limit":2097152},"expansiondepth":{"value":11,"limit":100},"expensivefunctioncount":{"value":1,"limit":500},"unstrip-depth":{"value":0,"limit":20},"unstrip-size":{"value":1552,"limit":5000000},"entityaccesscount":{"value":1,"limit":400},"timingprofile":["100.00%  159.470      1 -total"," 46.21%   73.685      1 Template:Information"," 31.49%   50.224      1 Template:Geograph"," 16.89%   26.938      1 Template:Location"," 10.05%   16.019     10 Template:SDC_statement_exist","  8.36%   13.326      1 Template:Cc-by-sa-2.0","  8.27%   13.190      1 Template:Credit_line","  6.70%   10.689      2 Template:Information_field","  6.13%    9.774      1 Template:Cc-by-sa-layout","  5.05%    8.053      1 Template:Object_location"]},"scribunto":{"limitreport-timeusage":{"value":"0.069","limit":"10.000"},"limitreport-memusage":{"value":2302240,"limit":52428800}},"cachereport":{"origin":"mw-web.eqiad.main-7bb5ff66d9-lm92q","timestamp":"20251125192513","ttl":2592000,"transientcontent":false}}});});</script>
<script type="application/ld+json">{"@context":"https:\/\/schema.org","@type":"ImageObject","contentUrl":"https:\/\/upload.wikimedia.org\/wikipedia\/commons\/0\/01\/Entrance_to_Wollaton_Hall_Stable_Block_-_geograph.org.uk_-_919090.jpg","license":"https:\/\/creativecommons.org\/licenses\/by-sa\/2.0","acquireLicensePage":"\/\/commons.wikimedia.org\/wiki\/File:Entrance_to_Wollaton_Hall_Stable_Block_-_geograph.org.uk_-_919090.jpg","uploadDate":"2011-02-21 22:47:51"}</script>
</body>
</html>"""

# The Regex pattern explained above
# Note: For the structure you showed, it looks like there are THREE wildcards
# The pattern: commons/*/*/FILENAME.jpg
# However, Wikipedia Commons URLs often have a structure like:
# /commons/a/aa/FILENAME.jpg (three wildcards between 'commons' and the file name)
# Let's assume you meant the common three-wildcard structure:
regex_pattern = re.compile(
    r"https://upload\.wikimedia\.org/wikipedia/commons/[^/]+/[^/]+/[^/]+\.jpg"
)

regex_2 = re.compile(
    r".+.jpg"
)

match = regex_pattern.search(text_data)

if match:
    found_link = match.group(0)
    found_link2 = regex_2.search(found_link).group(0)
    
    print(f"✅ Found matching link:\n{found_link2}")
else:
    print("❌ No matching link found.")