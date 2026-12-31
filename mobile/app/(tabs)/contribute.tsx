import Ionicons from '@expo/vector-icons/Ionicons';
import { useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ApiError, postJson } from '@/api/client';
import { useMeta } from '@/api/queries';
import { Button } from '@/components/Button';
import { TextField } from '@/components/TextField';
import { fonts, gradients, softShadow } from '@/theme/tokens';
import { useTheme } from '@/theme/ThemeProvider';
import { LinearGradient } from 'expo-linear-gradient';

type ContributionKind = 'new_place' | 'report';

type ContributionPayload = {
  kind: ContributionKind;
  name: string;
  message: string;
  sport?: string;
  city_name?: string;
  address?: string;
};

export default function ContributeScreen() {
  const { theme } = useTheme();
  const { colors } = theme;
  const insets = useSafeAreaInsets();
  const metaQuery = useMeta();
  const [kind, setKind] = useState<ContributionKind>('new_place');
  const [name, setName] = useState('');
  const [city, setCity] = useState('');
  const [address, setAddress] = useState('');
  const [sport, setSport] = useState<string | undefined>(undefined);
  const [message, setMessage] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [sent, setSent] = useState(false);
  const bottomInset = Math.max(insets.bottom, 22) + 80;

  const resetForm = () => {
    setKind('new_place');
    setName('');
    setCity('');
    setAddress('');
    setSport(undefined);
    setMessage('');
    setError(null);
    setSent(false);
  };

  const submit = async () => {
    const trimmedName = name.trim();
    const trimmedMessage = message.trim();
    if (trimmedName.length < 2) {
      setError('Indiquez le nom du lieu (2 caractères minimum).');
      return;
    }
    if (trimmedMessage.length < 5) {
      setError('Ajoutez quelques détails (5 caractères minimum).');
      return;
    }
    setError(null);
    setSubmitting(true);
    try {
      const payload: ContributionPayload = {
        kind,
        name: trimmedName,
        message: trimmedMessage,
        ...(sport ? { sport } : {}),
        ...(city.trim() ? { city_name: city.trim() } : {}),
        ...(address.trim() ? { address: address.trim() } : {}),
      };
      await postJson('/contributions', payload);
      setSent(true);
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : "Impossible d'envoyer la contribution. Réessayez.",
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <KeyboardAvoidingView
      style={[styles.flex, { backgroundColor: colors.background }]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{
          paddingTop: insets.top + 14,
          paddingHorizontal: 18,
          paddingBottom: bottomInset,
          gap: 14,
        }}
      >
        <View style={styles.header}>
          <Text style={styles.kicker}>AIDER LA COMMUNAUTÉ</Text>
          <Text style={[styles.heading, { color: colors.text }]}>Contribuer</Text>
          <Text style={[styles.lede, { color: colors.textMuted }]}>
            Un lieu manque ou une fiche contient une erreur ? Envoyez-nous l&apos;information, elle
            sera vérifiée avant publication.
          </Text>
        </View>

        {sent ? (
          <View
            style={[
              styles.successCard,
              {
                backgroundColor: colors.surface,
                borderColor: colors.border,
                ...softShadow,
              },
            ]}
          >
            <View style={[styles.successIcon, { backgroundColor: colors.primarySoft }]}>
              <Ionicons name="checkmark" size={28} color={colors.primary} />
            </View>
            <Text style={[styles.successTitle, { color: colors.text }]}>Merci !</Text>
            <Text style={[styles.successText, { color: colors.textMuted }]}>
              Votre contribution a bien été envoyée. Elle sera vérifiée avant d&apos;être ajoutée à
              la carte.
            </Text>
            <Button label="Envoyer une autre contribution" onPress={resetForm} />
          </View>
        ) : (
          <>
            <View style={[styles.segment, { backgroundColor: colors.surfaceAlt }]}>
              {(
                [
                  { key: 'new_place', label: 'Ajouter un lieu', icon: 'add-circle-outline' },
                  { key: 'report', label: 'Signaler une erreur', icon: 'flag-outline' },
                ] as const
              ).map((option) => {
                const active = kind === option.key;
                return (
                  <Pressable
                    key={option.key}
                    accessibilityRole="button"
                    accessibilityState={{ selected: active }}
                    onPress={() => {
                      setKind(option.key);
                      setError(null);
                    }}
                    style={[styles.segmentItem, active && styles.segmentItemActive]}
                  >
                    <Ionicons
                      name={option.icon}
                      size={15}
                      color={active ? colors.primary : colors.textMuted}
                    />
                    <Text
                      style={[
                        styles.segmentText,
                        { color: active ? colors.text : colors.textMuted },
                      ]}
                    >
                      {option.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <View
              style={[
                styles.formCard,
                {
                  backgroundColor: colors.surface,
                  borderColor: colors.border,
                  ...softShadow,
                },
              ]}
            >
              <TextField
                label={kind === 'new_place' ? 'Nom du lieu' : 'Lieu concerné'}
                value={name}
                onChangeText={setName}
                placeholder={kind === 'new_place' ? 'Ex. City stade des Lilas' : 'Ex. Stade Municipal'}
              />
              <TextField
                label="Ville"
                value={city}
                onChangeText={setCity}
                placeholder="Ex. Lyon"
              />
              <TextField
                label="Adresse (facultatif)"
                value={address}
                onChangeText={setAddress}
                placeholder="Numéro et rue"
              />

              {metaQuery.data?.sports?.length ? (
                <View style={{ gap: 7 }}>
                  <Text style={styles.fieldLabel}>Sport (facultatif)</Text>
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={styles.sportsRow}
                  >
                    {(metaQuery.data.sports ?? []).map((item) => {
                      const active = sport === item.key;
                      return (
                        <Pressable
                          key={item.key}
                          accessibilityRole="button"
                          accessibilityState={{ selected: active }}
                          onPress={() => setSport(active ? undefined : item.key)}
                          style={[
                            styles.sportChip,
                            {
                              backgroundColor: active ? colors.primary : colors.surfaceAlt,
                              borderColor: active ? colors.primary : colors.border,
                            },
                          ]}
                        >
                          <Text
                            style={[
                              styles.sportChipText,
                              { color: active ? colors.onPrimary : colors.text },
                            ]}
                          >
                            {item.label}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </ScrollView>
                </View>
              ) : null}

              <TextField
                label={kind === 'new_place' ? 'Description du lieu' : "Description de l'erreur"}
                value={message}
                onChangeText={setMessage}
                placeholder={
                  kind === 'new_place'
                    ? 'Accès, équipements, horaires, précisions utiles…'
                    : 'Horaires erronés, lieu fermé, mauvaise adresse…'
                }
                multiline
              />
            </View>

            {error ? (
              <View
                style={[
                  styles.errorBox,
                  { backgroundColor: colors.accentSoft, borderColor: colors.accent },
                ]}
              >
                <Ionicons name="alert-circle-outline" size={17} color={colors.accent} />
                <Text style={[styles.errorText, { color: colors.accent }]}>{error}</Text>
              </View>
            ) : null}

            <Pressable
              accessibilityRole="button"
              accessibilityLabel={
                submitting
                  ? 'Envoi en cours'
                  : kind === 'new_place'
                    ? 'Envoyer le lieu'
                    : "Envoyer le signalement"
              }
              accessibilityState={{ disabled: submitting }}
              disabled={submitting}
              onPress={() => void submit()}
              style={({ pressed }) => [
                styles.submitWrap,
                { opacity: submitting ? 0.6 : pressed ? 0.9 : 1 },
              ]}
            >
              <LinearGradient
                colors={gradients.forest}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={styles.submit}
              >
                <Text style={styles.submitText}>
                  {submitting
                    ? 'Envoi…'
                    : kind === 'new_place'
                      ? 'Envoyer le lieu'
                      : 'Envoyer le signalement'}
                </Text>
                <Ionicons name="arrow-forward" size={17} color="#FFFFFF" />
              </LinearGradient>
            </Pressable>
          </>
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  header: { gap: 4, paddingHorizontal: 4 },
  kicker: {
    fontFamily: fonts.extrabold,
    fontSize: 10,
    letterSpacing: 1.1,
    textTransform: 'uppercase',
    color: '#7A847C',
  },
  heading: {
    fontFamily: fonts.extrabold,
    fontSize: 27,
    letterSpacing: -0.7,
  },
  lede: {
    marginTop: 4,
    fontFamily: fonts.medium,
    fontSize: 12.5,
    lineHeight: 18,
  },
  segment: {
    height: 44,
    borderRadius: 16,
    padding: 4,
    flexDirection: 'row',
    gap: 4,
  },
  segmentItem: {
    flex: 1,
    borderRadius: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  segmentItemActive: {
    backgroundColor: '#FFFEFB',
    shadowColor: '#0F2016',
    shadowOpacity: 0.12,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
    elevation: 3,
  },
  segmentText: {
    fontFamily: fonts.extrabold,
    fontSize: 11.5,
  },
  formCard: {
    borderRadius: 24,
    borderWidth: 1,
    padding: 14,
    gap: 12,
  },
  fieldLabel: {
    marginLeft: 4,
    fontFamily: fonts.bold,
    fontSize: 11,
    color: '#7A847C',
  },
  sportsRow: { gap: 7, paddingRight: 4 },
  sportChip: {
    height: 34,
    paddingHorizontal: 11,
    borderRadius: 999,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sportChipText: {
    fontFamily: fonts.bold,
    fontSize: 11.5,
  },
  errorBox: {
    borderWidth: 1,
    borderRadius: 16,
    paddingHorizontal: 12,
    paddingVertical: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  errorText: {
    flex: 1,
    fontFamily: fonts.semibold,
    fontSize: 12,
    lineHeight: 17,
  },
  submitWrap: {
    borderRadius: 17,
    shadowColor: '#1B4331',
    shadowOpacity: 0.3,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 9 },
    elevation: 8,
  },
  submit: {
    height: 50,
    borderRadius: 17,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 9,
  },
  submitText: {
    color: '#FFFFFF',
    fontFamily: fonts.extrabold,
    fontSize: 13.5,
    letterSpacing: -0.2,
  },
  successCard: {
    borderRadius: 24,
    borderWidth: 1,
    padding: 22,
    alignItems: 'center',
    gap: 10,
  },
  successIcon: {
    width: 64,
    height: 64,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  successTitle: {
    fontFamily: fonts.extrabold,
    fontSize: 21,
    letterSpacing: -0.5,
  },
  successText: {
    textAlign: 'center',
    fontFamily: fonts.medium,
    fontSize: 13,
    lineHeight: 19,
    marginBottom: 6,
  },
});
