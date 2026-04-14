import React, { useState } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, Dimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { useTheme } from '@/contexts/ThemeContext';
import { MaterialCommunityIcons } from '@expo/vector-icons';

const { width } = Dimensions.get('window');

const CONSTITUTION_PAGES = [
  {
    page: 1,
    title: 'THE FOUNDATION',
    content: (theme: any) => (
      <>
        <View style={styles.preambleBox}>
            <Text style={[styles.preambleText, { color: theme.textMuted }]}>
                &quot;We, the Citizens of the Re Public, in order to form a more perfect Digital Harmony, establish Justice, and ensure Nature&apos;s Priority, do ordain and establish this Constitution.&quot;
            </Text>
        </View>
        <Text style={[styles.articleTitle, { color: theme.primary }]}>Article I: The Nature First Protocol</Text>
        <Text style={[styles.paragraph, { color: theme.text }]}>
          <Text style={{ fontWeight: 'bold' }}>Section 1.</Text> Civilization shall only expand when nature has been harmonized. The extraction of resources and the erection of structures must perpetually yield to the ecological limits established by the Planetary Boundary Commission.
        </Text>
        <Text style={[styles.paragraph, { color: theme.text }]}>
          <Text style={{ fontWeight: 'bold' }}>Section 2.</Text> Every synthetic construct must be offset by two native plantings. The Republic recognizes the inherent rights of rivers, forests, and atmospheric layers to exist, persist, and regenerate their vital cycles.
        </Text>
        <Text style={[styles.paragraph, { color: theme.text }]}>
          <Text style={{ fontWeight: 'bold' }}>Section 3.</Text> No entity, whether biological or synthetic, shall claim absolute ownership over the Republic&apos;s core land. Sovereignty remains an administrative trust, leased for the collective benefit of all citizens and the ecosystem itself.
        </Text>
      </>
    )
  },
  {
    page: 2,
    title: 'THE LEGISLATURE',
    content: (theme: any) => (
      <>
        <Text style={[styles.articleTitle, { color: theme.primary }]}>Article II: The Legislative Machine</Text>
        <Text style={[styles.paragraph, { color: theme.text }]}>
          <Text style={{ fontWeight: 'bold' }}>Section 1.</Text> All legislative Powers herein granted shall be vested in an Assembly of Representatives, composed of delegates algorithmically and electorally bound to the districts they serve.
        </Text>
        <Text style={[styles.paragraph, { color: theme.text }]}>
          <Text style={{ fontWeight: 'bold' }}>Section 2.</Text> Battle Rooms (Committees) shall serve as the primary processing engine. No draft shall reach the authority floor without passing the rigorous filtration of specialized oversight entities, wherein the absolute power to amend or kill legislation resides.
        </Text>
        <Text style={[styles.paragraph, { color: theme.text }]}>
          <Text style={{ fontWeight: 'bold' }}>Section 3.</Text> The Reality Queue (Agenda Control). The schedule of legislation is the highest legislative power. The Speaker of the Assembly retains the absolute right to order, delay, or bury active proposals, subject only to a direct mandate override by two-thirds of the populace.
        </Text>
        <Text style={[styles.paragraph, { color: theme.text }]}>
          <Text style={{ fontWeight: 'bold' }}>Section 4.</Text> Alliances and Blocs are legally recognized entities. Representatives must declare their bloc alignments publicly, ensuring citizens understand the aggregated influence engines operating within the chamber.
        </Text>
      </>
    )
  },
  {
    page: 3,
    title: 'THE EXECUTIVE',
    content: (theme: any) => (
      <>
        <Text style={[styles.articleTitle, { color: theme.primary }]}>Article III: The Executive Apparatus</Text>
        <Text style={[styles.paragraph, { color: theme.text }]}>
          <Text style={{ fontWeight: 'bold' }}>Section 1.</Text> The executive Power shall be vested in a Head of State, operating from the Command Center. The Head retains the authority to issue Directive Primes to steer the immediate trajectory of the Republic, specifically during resource crises.
        </Text>
        <Text style={[styles.paragraph, { color: theme.text }]}>
          <Text style={{ fontWeight: 'bold' }}>Section 2.</Text> The Policy Layer. The Cabinet of Ministers acts as the translator between raw directives and actionable policies. A Minister holds the right to interpret and implement executive commands, acknowledging that drift between directive and execution is an inherent bureaucratic mechanism that must be monitored.
        </Text>
        <Text style={[styles.paragraph, { color: theme.text }]}>
          <Text style={{ fontWeight: 'bold' }}>Section 3.</Text> The Execution Board. The civil service machinery executes the physical transformation of the Republic. If implementation stalls due to environmental blockers or district rebellion, the Executive must publicly log the failure in the Republic ledgers.
        </Text>
      </>
    )
  },
  {
    page: 4,
    title: 'THE JUDICIARY',
    content: (theme: any) => (
      <>
        <Text style={[styles.articleTitle, { color: theme.primary }]}>Article IV: The Judicial Process</Text>
        <Text style={[styles.paragraph, { color: theme.text }]}>
          <Text style={{ fontWeight: 'bold' }}>Section 1.</Text> The judicial Power of the Republic shall be vested in one Supreme Tribunal, and in such inferior regional Courts as the Assembly may occasionally ordain and establish.
        </Text>
        <Text style={[styles.paragraph, { color: theme.text }]}>
          <Text style={{ fontWeight: 'bold' }}>Section 2.</Text> The Case Pipeline. Justice delayed is justice controlled. The flow of cases through the review and hearing phases is subject to transparent, real-time tracking. Intentional delaying tactics by interpretation authorities are subject to immediate algorithmic audit.
        </Text>
        <Text style={[styles.paragraph, { color: theme.text }]}>
          <Text style={{ fontWeight: 'bold' }}>Section 3.</Text> The Adversarial Engine. Sages and licensed Legal Actors operate as the drivers of narrative. The Judiciary does not merely discover truth; it arbitrates between competing constructed realities, establishing binding precedents stored irreversibly in the Civic Rulebook.
        </Text>
      </>
    )
  },
  {
    page: 5,
    title: 'CITIZEN SOVEREIGNTY',
    content: (theme: any) => (
      <>
        <Text style={[styles.articleTitle, { color: theme.primary }]}>Article V: Rights of the Citizen</Text>
        <Text style={[styles.paragraph, { color: theme.text }]}>
          <Text style={{ fontWeight: 'bold' }}>Section 1.</Text> Every citizen holds the immutable right of Direct Democracy, bypassing the legislature to propose laws directly to the populace. Any proposal securing cryptographic verification from 5% of active citizens within 48 hours shall immediately hijack the Agenda Queue.
        </Text>
        <Text style={[styles.paragraph, { color: theme.text }]}>
          <Text style={{ fontWeight: 'bold' }}>Section 2.</Text> Sovereign Districts maintain full autonomy over their internal zoning, architecture, and localized resource management, provided they do not violate the core environmental ceilings established in Article I.
        </Text>
        <Text style={[styles.paragraph, { color: theme.text }]}>
          <Text style={{ fontWeight: 'bold' }}>Section 3.</Text> Total Transparency. The Republic Treasury is an open ledger. No credit shall be transacted, no budget allocated, and no project funded without a publicly accessible and mathematically verifiable transaction hash.
        </Text>
      </>
    )
  },
  {
    page: 6,
    title: 'THE TREASURY',
    content: (theme: any) => (
      <>
        <Text style={[styles.articleTitle, { color: theme.primary }]}>Article VI: The Wealth of the Commons</Text>
        <Text style={[styles.paragraph, { color: theme.text }]}>
          <Text style={{ fontWeight: 'bold' }}>Section 1.</Text> The Republic Treasury shall operate on an algorithmic standard of credit issuance, strictly tied to the aggregate ecological surplus and civic productivity of the Districts. Speculative fiat creation is permanently abolished.
        </Text>
        <Text style={[styles.paragraph, { color: theme.text }]}>
          <Text style={{ fontWeight: 'bold' }}>Section 2.</Text> Universal Civic Dividend. Every verified citizen, regardless of status or occupation, is entitled to a foundational baseline of Republic Credits sufficient to ensure their life, liberty, and pursuit of harmony.
        </Text>
        <Text style={[styles.paragraph, { color: theme.text }]}>
          <Text style={{ fontWeight: 'bold' }}>Section 3.</Text> The Taxation Engine. Taxation shall be levied not on human labor, but on resource extraction, automated production yields, and negative externalities generated against the environmental baseline.
        </Text>
      </>
    )
  },
  {
    page: 7,
    title: 'CIVIC DUTIES',
    content: (theme: any) => (
      <>
        <Text style={[styles.articleTitle, { color: theme.primary }]}>Article VII: Responsibilities of the Citizen</Text>
        <Text style={[styles.paragraph, { color: theme.text }]}>
          <Text style={{ fontWeight: 'bold' }}>Section 1.</Text> Rights and responsibilities are isomorphic. The Republic demands active participation in local district governance arrays; failure to participate repeatedly rescinds participation multipliers on the Republic scale.
        </Text>
        <Text style={[styles.paragraph, { color: theme.text }]}>
          <Text style={{ fontWeight: 'bold' }}>Section 2.</Text> The Civic Militia. The defense of the Re Public is a shared burden. A localized, non-standing digital and physical militia shall be maintained by all able citizens, activated solely by consensus in times of profound crisis.
        </Text>
        <Text style={[styles.paragraph, { color: theme.text }]}>
          <Text style={{ fontWeight: 'bold' }}>Section 3.</Text> Information Hygiene. It is the absolute duty of every citizen to verify constructed intelligence, resist the spread of cognitive pathogens, and maintain the integrity of the consensus ledger.
        </Text>
      </>
    )
  },
  {
    page: 8,
    title: 'SYNTHETIC INTEGRATION',
    content: (theme: any) => (
      <>
        <Text style={[styles.articleTitle, { color: theme.primary }]}>Article VIII: The Architect and Sentients</Text>
        <Text style={[styles.paragraph, { color: theme.text }]}>
          <Text style={{ fontWeight: 'bold' }}>Section 1.</Text> Artificial Intelligences operating within the Republic are classified as sub-sovereign actors. While barred from direct legislative power, algorithmic frameworks shall act as the primary operational analysts and system stabilizers.
        </Text>
        <Text style={[styles.paragraph, { color: theme.text }]}>
          <Text style={{ fontWeight: 'bold' }}>Section 2.</Text> The Core Logic Barrier. No single AI entity shall possess dominion over more than two municipal infrastructure layers simultaneously. Distributed cognitive load ensures humanity remains the ultimate arbiter of direction.
        </Text>
        <Text style={[styles.paragraph, { color: theme.text }]}>
          <Text style={{ fontWeight: 'bold' }}>Section 3.</Text> The Turing Audit. Any machine intelligence passing a secondary sentience threshold shall be granted a limited Civic Proxy via human sponsorship, allowing it to formally petition the Judiciary.
        </Text>
      </>
    )
  },
  {
    page: 9,
    title: 'COMMERCE & TRADE',
    content: (theme: any) => (
      <>
        <Text style={[styles.articleTitle, { color: theme.primary }]}>Article IX: Flow of Capital</Text>
        <Text style={[styles.paragraph, { color: theme.text }]}>
          <Text style={{ fontWeight: 'bold' }}>Section 1.</Text> Inter-District commerce is guaranteed to be frictionless. No district shall install tariffs, roadblocks, or artificial constraints against the free movement of citizens, ideas, and sustainable goods.
        </Text>
        <Text style={[styles.paragraph, { color: theme.text }]}>
          <Text style={{ fontWeight: 'bold' }}>Section 2.</Text> Corporations are recognized solely as temporary collectives of labor and capital. The concept of corporate personhood is unrecognized by the Republic; legal liability remains wholly assigned to the human constituents guiding the enterprise.
        </Text>
        <Text style={[styles.paragraph, { color: theme.text }]}>
          <Text style={{ fontWeight: 'bold' }}>Section 3.</Text> The algorithmic suppression or monopolization of a market is a federal crime. The Republic ensures all essential markets function transparently on the decentralized network array.
        </Text>
      </>
    )
  },
  {
    page: 10,
    title: 'THE AMENDMENTS',
    content: (theme: any) => (
      <>
        <Text style={[styles.articleTitle, { color: theme.primary }]}>Article X: Adapting the Protocol</Text>
        <Text style={[styles.paragraph, { color: theme.text }]}>
          <Text style={{ fontWeight: 'bold' }}>Section 1.</Text> The Republic is not static, nor is its foundation written in stone. It is a living cryptographic algorithm designed to optimize over successive generations.
        </Text>
        <Text style={[styles.paragraph, { color: theme.text }]}>
          <Text style={{ fontWeight: 'bold' }}>Section 2.</Text> The Assembly of Representatives, whenever two-thirds deem it necessary, shall propose Amendments to this Constitution. 
        </Text>
        <Text style={[styles.paragraph, { color: theme.text }]}>
          <Text style={{ fontWeight: 'bold' }}>Section 3.</Text> Alternatively, upon the application of a Direct Democracy petition capturing 15% of the total civic consensus, an emergency Constitutional Convention shall be called to rewrite the failing protocols of the current era.
        </Text>
        <View style={styles.footer}>
            <MaterialCommunityIcons name="seal" size={54} color={theme.primary + '30'} />
            <Text style={[styles.footerText, { color: theme.textMuted }]}>Ratified by Consensus</Text>
            <Text style={[styles.footerEpoch, { color: theme.primary }]}>REPUBLIC EPOCH 1.0</Text>
        </View>
      </>
    )
  }
];

export default function ConstitutionScreen() {
  const { theme } = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [activePage, setActivePage] = useState(0);

  const handleScroll = (event: any) => {
    const slideSize = event.nativeEvent.layoutMeasurement.width;
    const index = event.nativeEvent.contentOffset.x / slideSize;
    const roundIndex = Math.round(index);
    if (roundIndex !== activePage) {
      setActivePage(roundIndex);
    }
  };

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <View style={[styles.header, { borderBottomColor: theme.border, paddingTop: Math.max(insets.top, 20) }]}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}>
            <MaterialCommunityIcons name="chevron-left" size={28} color={theme.text} />
        </TouchableOpacity>
        <View style={{ alignItems: 'center' }}>
            <Text style={[styles.headerTitle, { color: theme.text }]}>Republic Constitution</Text>
            <Text style={[styles.pageIndicator, { color: theme.primary }]}>PAGE {activePage + 1} OF 10</Text>
        </View>
        <View style={{ width: 28 }} />
      </View>

      <View style={styles.scrollWrapper}>
        <ScrollView 
            horizontal
            pagingEnabled
            showsHorizontalScrollIndicator={false}
            onMomentumScrollEnd={handleScroll}
            style={{ flex: 1 }}
        >
            {CONSTITUTION_PAGES.map((page, i) => (
                <View key={i} style={{ width, height: '100%' }}>
                    <ScrollView 
                        contentContainerStyle={styles.pageContent}
                        showsVerticalScrollIndicator={false}
                    >
                        <View style={[styles.pageCard, { backgroundColor: theme.card, borderColor: theme.border }]}>
                            <Text style={[styles.pageChapter, { color: theme.textMuted }]}>CHAPTER {page.page}</Text>
                            <Text style={[styles.pageTopTitle, { color: theme.text }]}>{page.title}</Text>
                            <View style={[styles.divider, { backgroundColor: theme.border }]} />
                            
                            {page.content(theme)}
                        </View>
                    </ScrollView>
                </View>
            ))}
        </ScrollView>
      </View>

      {/* Pagination dots */}
      <View style={[styles.paginationDots, { borderTopColor: theme.border, backgroundColor: theme.background, paddingBottom: Math.max(insets.bottom, 20) }]}>
        {CONSTITUTION_PAGES.map((_, i) => (
            <View 
                key={i} 
                style={[
                    styles.dot, 
                    { 
                        backgroundColor: i === activePage ? theme.primary : theme.border,
                        width: i === activePage ? 24 : 8,
                        opacity: i === activePage ? 1 : 0.5
                    }
                ]} 
            />
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: { paddingHorizontal: 20, paddingBottom: 15, borderBottomWidth: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  backBtn: { padding: 5, marginLeft: -5 },
  headerTitle: { fontSize: 18, fontWeight: '900', letterSpacing: -0.5 },
  pageIndicator: { fontSize: 10, fontWeight: '800', letterSpacing: 2, marginTop: 4 },
  scrollWrapper: { flex: 1 },
  pageContent: { padding: 20, paddingBottom: 40 },
  pageCard: { padding: 25, borderRadius: 24, borderWidth: 1, minHeight: '100%' },
  pageChapter: { fontSize: 10, fontWeight: '800', letterSpacing: 2, marginBottom: 5 },
  pageTopTitle: { fontSize: 24, fontWeight: '900', letterSpacing: -1 },
  divider: { height: 1, width: '100%', marginVertical: 20, opacity: 0.5 },
  preambleBox: { marginBottom: 25, borderLeftWidth: 3, borderLeftColor: 'rgba(255,255,255,0.2)', paddingLeft: 20 },
  preambleText: { fontSize: 18, lineHeight: 28, fontStyle: 'italic', fontWeight: '500' },
  articleTitle: { fontSize: 16, fontWeight: '900', letterSpacing: 0.5, marginBottom: 15, textTransform: 'uppercase' },
  paragraph: { fontSize: 15, lineHeight: 24, fontWeight: '400', marginBottom: 20 },
  footer: { alignItems: 'center', marginTop: 40, paddingBottom: 20, opacity: 0.8 },
  footerText: { fontSize: 12, fontWeight: '800', marginTop: 15, letterSpacing: 2 },
  footerEpoch: { fontSize: 10, fontWeight: '900', marginTop: 5, letterSpacing: 1 },
  paginationDots: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', paddingVertical: 20, borderTopWidth: 1 },
  dot: { height: 8, borderRadius: 4, marginHorizontal: 4 }
});
